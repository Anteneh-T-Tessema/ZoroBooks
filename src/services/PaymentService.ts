import { EntityManager } from '@mikro-orm/core';
import { Payment, PaymentStatus, PaymentMethod } from '../models/Payment';
import { Invoice } from '../models/Invoice';
import { Customer } from '../models/Customer';
import { Organization } from '../models/Organization';
import { StripeGateway, StripeConfig } from '../gateways/StripeGateway';
import { PayPalGateway, PayPalConfig } from '../gateways/PayPalGateway';
import { 
  PaymentGateway, 
  PaymentRequest, 
  PaymentResponse, 
  RefundRequest, 
  RefundResponse,
  WebhookEvent 
} from '../interfaces/PaymentGateway';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export interface PaymentServiceConfig {
  stripe?: StripeConfig;
  paypal?: PayPalConfig;
  defaultGateway: 'stripe' | 'paypal';
  enabledGateways: ('stripe' | 'paypal')[];
}

export interface CreatePaymentRequest {
  amount: number;
  currency: string;
  customerId: string;
  invoiceId?: string;
  description?: string;
  paymentMethod?: PaymentMethod;
  gateway?: 'stripe' | 'paypal';
  metadata?: Record<string, any>;
}

export interface ProcessPaymentResult {
  success: boolean;
  payment?: Payment;
  clientSecret?: string;
  redirectUrl?: string;
  requiresAction?: boolean;
  error?: string;
}

export class PaymentService {
  private gateways: Map<string, PaymentGateway> = new Map();
  private config: PaymentServiceConfig;

  constructor(private em: EntityManager, config: PaymentServiceConfig) {
    this.config = config;
    this.initializeGateways();
  }

  private initializeGateways(): void {
    // Initialize Stripe gateway
    if (this.config.stripe && this.config.enabledGateways.includes('stripe')) {
      const stripeGateway = new StripeGateway(this.config.stripe, process.env.NODE_ENV !== 'production');
      this.gateways.set('stripe', stripeGateway);
      
      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Stripe gateway initialized');
    }

    // Initialize PayPal gateway
    if (this.config.paypal && this.config.enabledGateways.includes('paypal')) {
      const paypalGateway = new PayPalGateway(this.config.paypal, process.env.NODE_ENV !== 'production');
      this.gateways.set('paypal', paypalGateway);
      
      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'PayPal gateway initialized');
    }

    if (this.gateways.size === 0) {
      throw new Error('No payment gateways configured');
    }
  }

  /**
   * Create a payment intent/order
   */
  async createPayment(request: CreatePaymentRequest): Promise<ProcessPaymentResult> {
    try {
      // Get customer and validate
      const customer = await this.em.findOne(Customer, { id: request.customerId }, {
        populate: ['organization']
      });

      if (!customer) {
        return {
          success: false,
          error: 'Customer not found'
        };
      }

      // Get invoice if provided
      let invoice: Invoice | null = null;
      if (request.invoiceId) {
        invoice = await this.em.findOne(Invoice, { id: request.invoiceId });
        if (!invoice) {
          return {
            success: false,
            error: 'Invoice not found'
          };
        }
      }

      // Determine which gateway to use
      const gatewayName = request.gateway || this.config.defaultGateway;
      const gateway = this.gateways.get(gatewayName);

      if (!gateway) {
        return {
          success: false,
          error: `Payment gateway '${gatewayName}' not available`
        };
      }

      // Create payment record
      const payment = this.em.create(Payment, {
        invoice,
        customer,
        organization: customer.organization,
        amount: request.amount,
        currency: request.currency,
        paymentMethod: this.mapPaymentMethodToEnum(request.paymentMethod || PaymentMethod.CREDIT_CARD),
        paymentProcessor: gatewayName,
        status: PaymentStatus.PENDING,
        metadata: {
          ...request.metadata,
          gatewayName,
          originalRequest: {
            amount: request.amount,
            currency: request.currency,
            description: request.description
          }
        }\n      });\n\n      await this.em.persistAndFlush(payment);\n\n      // Create payment request for gateway\n      const paymentRequest: PaymentRequest = {\n        amount: request.amount,\n        currency: request.currency,\n        description: request.description || `Payment for ${invoice?.invoiceNumber || 'services'}`,\n        metadata: {\n          paymentId: payment.id,\n          customerId: customer.id,\n          organizationId: customer.organization.id,\n          invoiceId: invoice?.id,\n          ...request.metadata\n        }\n      };\n\n      // Process payment through gateway\n      const gatewayResponse = await gateway.processPayment(paymentRequest);\n\n      if (!gatewayResponse.success) {\n        payment.status = PaymentStatus.FAILED;\n        payment.failureReason = gatewayResponse.error?.message;\n        await this.em.persistAndFlush(payment);\n\n        return {\n          success: false,\n          error: gatewayResponse.error?.message || 'Payment processing failed'\n        };\n      }\n\n      // Update payment with gateway response\n      payment.processorTransactionId = gatewayResponse.transactionId;\n      payment.status = this.mapGatewayStatusToPaymentStatus(gatewayResponse.status);\n      \n      if (gatewayResponse.fees) {\n        payment.processorFee = gatewayResponse.fees;\n        payment.netAmount = payment.amount - gatewayResponse.fees;\n      }\n\n      payment.metadata = {\n        ...payment.metadata,\n        gatewayResponse: {\n          transactionId: gatewayResponse.transactionId,\n          status: gatewayResponse.status,\n          clientSecret: gatewayResponse.clientSecret\n        }\n      };\n\n      await this.em.persistAndFlush(payment);\n\n      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Payment created successfully', {\n        paymentId: payment.id,\n        gateway: gatewayName,\n        amount: request.amount,\n        currency: request.currency,\n        status: payment.status\n      });\n\n      return {\n        success: true,\n        payment,\n        clientSecret: gatewayResponse.clientSecret,\n        redirectUrl: gatewayResponse.nextAction?.redirectUrl,\n        requiresAction: gatewayResponse.status === 'requires_action'\n      };\n\n    } catch (error) {\n      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Payment creation failed', {\n        error: error instanceof Error ? error.message : 'Unknown error',\n        request\n      });\n\n      return {\n        success: false,\n        error: error instanceof Error ? error.message : 'Payment creation failed'\n      };\n    }\n  }\n\n  /**\n   * Process a refund\n   */\n  async processRefund(\n    paymentId: string, \n    amount?: number, \n    reason?: string\n  ): Promise<{ success: boolean; refundId?: string; error?: string }> {\n    try {\n      const payment = await this.em.findOne(Payment, { id: paymentId }, {\n        populate: ['invoice', 'customer', 'organization']\n      });\n\n      if (!payment) {\n        return {\n          success: false,\n          error: 'Payment not found'\n        };\n      }\n\n      if (payment.status !== PaymentStatus.COMPLETED) {\n        return {\n          success: false,\n          error: 'Payment is not in completed status'\n        };\n      }\n\n      const gateway = this.gateways.get(payment.paymentProcessor);\n      if (!gateway) {\n        return {\n          success: false,\n          error: `Payment gateway '${payment.paymentProcessor}' not available`\n        };\n      }\n\n      const refundAmount = amount || payment.amount;\n      if (refundAmount > payment.amount) {\n        return {\n          success: false,\n          error: 'Refund amount cannot exceed payment amount'\n        };\n      }\n\n      // Process refund through gateway\n      const refundRequest: RefundRequest = {\n        transactionId: payment.processorTransactionId!,\n        amount: refundAmount,\n        reason: reason as any,\n        metadata: {\n          paymentId: payment.id,\n          originalAmount: payment.amount.toString()\n        }\n      };\n\n      const refundResponse = await gateway.refundPayment(refundRequest);\n\n      if (!refundResponse.success) {\n        return {\n          success: false,\n          error: refundResponse.error?.message || 'Refund processing failed'\n        };\n      }\n\n      // Update payment status\n      if (refundAmount === payment.amount) {\n        payment.status = PaymentStatus.REFUNDED;\n      } else {\n        payment.status = PaymentStatus.PARTIALLY_REFUNDED;\n      }\n\n      // Update metadata with refund information\n      payment.metadata = {\n        ...payment.metadata,\n        refunds: [\n          ...(payment.metadata?.refunds || []),\n          {\n            refundId: refundResponse.refundId,\n            amount: refundAmount,\n            reason,\n            processedAt: new Date().toISOString(),\n            gateway: payment.paymentProcessor\n          }\n        ]\n      };\n\n      await this.em.persistAndFlush(payment);\n\n      // Update invoice status if needed\n      if (payment.invoice) {\n        await this.updateInvoicePaymentStatus(payment.invoice);\n      }\n\n      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Refund processed successfully', {\n        paymentId: payment.id,\n        refundId: refundResponse.refundId,\n        amount: refundAmount,\n        reason\n      });\n\n      return {\n        success: true,\n        refundId: refundResponse.refundId\n      };\n\n    } catch (error) {\n      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Refund processing failed', {\n        error: error instanceof Error ? error.message : 'Unknown error',\n        paymentId,\n        amount\n      });\n\n      return {\n        success: false,\n        error: error instanceof Error ? error.message : 'Refund processing failed'\n      };\n    }\n  }\n\n  /**\n   * Get payment status from gateway\n   */\n  async getPaymentStatus(paymentId: string): Promise<{\n    success: boolean;\n    payment?: Payment;\n    gatewayStatus?: string;\n    error?: string;\n  }> {\n    try {\n      const payment = await this.em.findOne(Payment, { id: paymentId }, {\n        populate: ['invoice', 'customer', 'organization']\n      });\n\n      if (!payment) {\n        return {\n          success: false,\n          error: 'Payment not found'\n        };\n      }\n\n      const gateway = this.gateways.get(payment.paymentProcessor);\n      if (!gateway || !payment.processorTransactionId) {\n        return {\n          success: true,\n          payment\n        };\n      }\n\n      // Get status from gateway\n      const gatewayResponse = await gateway.getPaymentStatus(payment.processorTransactionId);\n\n      if (gatewayResponse.success) {\n        // Update payment status if it has changed\n        const newStatus = this.mapGatewayStatusToPaymentStatus(gatewayResponse.status);\n        if (newStatus !== payment.status) {\n          payment.status = newStatus;\n          \n          if (newStatus === PaymentStatus.COMPLETED && !payment.processedAt) {\n            payment.processedAt = new Date();\n            \n            // Update invoice status if payment is completed\n            if (payment.invoice) {\n              await this.updateInvoicePaymentStatus(payment.invoice);\n            }\n          }\n          \n          await this.em.persistAndFlush(payment);\n        }\n      }\n\n      return {\n        success: true,\n        payment,\n        gatewayStatus: gatewayResponse.status\n      };\n\n    } catch (error) {\n      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Failed to get payment status', {\n        error: error instanceof Error ? error.message : 'Unknown error',\n        paymentId\n      });\n\n      return {\n        success: false,\n        error: error instanceof Error ? error.message : 'Failed to get payment status'\n      };\n    }\n  }\n\n  /**\n   * Handle webhook events\n   */\n  async handleWebhook(\n    gatewayName: string, \n    payload: string, \n    signature: string, \n    secret: string\n  ): Promise<{ success: boolean; error?: string }> {\n    try {\n      const gateway = this.gateways.get(gatewayName);\n      if (!gateway) {\n        return {\n          success: false,\n          error: `Gateway '${gatewayName}' not found`\n        };\n      }\n\n      // Verify webhook\n      const event = await gateway.verifyWebhook(payload, signature, secret);\n      if (!event) {\n        return {\n          success: false,\n          error: 'Webhook verification failed'\n        };\n      }\n\n      // Handle webhook event\n      await gateway.handleWebhook(event);\n      \n      // Process webhook event in our system\n      await this.processWebhookEvent(gatewayName, event);\n\n      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Webhook processed successfully', {\n        gateway: gatewayName,\n        eventType: event.type,\n        eventId: event.id\n      });\n\n      return { success: true };\n\n    } catch (error) {\n      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Webhook processing failed', {\n        error: error instanceof Error ? error.message : 'Unknown error',\n        gateway: gatewayName\n      });\n\n      return {\n        success: false,\n        error: error instanceof Error ? error.message : 'Webhook processing failed'\n      };\n    }\n  }\n\n  /**\n   * Get payment statistics\n   */\n  async getPaymentStatistics(organizationId: string, startDate?: Date, endDate?: Date): Promise<{\n    totalPayments: number;\n    totalAmount: number;\n    successRate: number;\n    averageAmount: number;\n    gatewayBreakdown: Record<string, { count: number; amount: number }>;\n    statusBreakdown: Record<string, number>;\n    monthlyTrends: Array<{ month: string; amount: number; count: number }>;\n  }> {\n    const whereClause: any = { organization: organizationId };\n    \n    if (startDate && endDate) {\n      whereClause.createdAt = { $gte: startDate, $lte: endDate };\n    }\n\n    const payments = await this.em.find(Payment, whereClause);\n    const completedPayments = payments.filter(p => p.status === PaymentStatus.COMPLETED);\n    \n    const totalPayments = payments.length;\n    const totalAmount = completedPayments.reduce((sum, p) => sum + p.amount, 0);\n    const successRate = totalPayments > 0 ? (completedPayments.length / totalPayments) * 100 : 0;\n    const averageAmount = completedPayments.length > 0 ? totalAmount / completedPayments.length : 0;\n\n    // Gateway breakdown\n    const gatewayBreakdown: Record<string, { count: number; amount: number }> = {};\n    completedPayments.forEach(p => {\n      if (!gatewayBreakdown[p.paymentProcessor]) {\n        gatewayBreakdown[p.paymentProcessor] = { count: 0, amount: 0 };\n      }\n      gatewayBreakdown[p.paymentProcessor].count++;\n      gatewayBreakdown[p.paymentProcessor].amount += p.amount;\n    });\n\n    // Status breakdown\n    const statusBreakdown: Record<string, number> = {};\n    payments.forEach(p => {\n      statusBreakdown[p.status] = (statusBreakdown[p.status] || 0) + 1;\n    });\n\n    // Monthly trends (last 12 months)\n    const monthlyTrends: Array<{ month: string; amount: number; count: number }> = [];\n    const now = new Date();\n    \n    for (let i = 11; i >= 0; i--) {\n      const monthStart = new Date(now.getFullYear(), now.getMonth() - i, 1);\n      const monthEnd = new Date(now.getFullYear(), now.getMonth() - i + 1, 0);\n      \n      const monthPayments = completedPayments.filter(p => \n        p.processedAt && p.processedAt >= monthStart && p.processedAt <= monthEnd\n      );\n      \n      monthlyTrends.push({\n        month: monthStart.toISOString().substring(0, 7), // YYYY-MM format\n        amount: monthPayments.reduce((sum, p) => sum + p.amount, 0),\n        count: monthPayments.length\n      });\n    }\n\n    return {\n      totalPayments,\n      totalAmount,\n      successRate,\n      averageAmount,\n      gatewayBreakdown,\n      statusBreakdown,\n      monthlyTrends\n    };\n  }\n\n  /**\n   * Get available payment gateways\n   */\n  getAvailableGateways(): Array<{ name: string; displayName: string; isHealthy: boolean }> {\n    return Array.from(this.gateways.entries()).map(([name, gateway]) => ({\n      name,\n      displayName: gateway.getGatewayName(),\n      isHealthy: true // Could implement health check here\n    }));\n  }\n\n  /**\n   * Test gateway connectivity\n   */\n  async testGatewayHealth(gatewayName?: string): Promise<Record<string, any>> {\n    const results: Record<string, any> = {};\n    \n    const gatewaysToTest = gatewayName \n      ? [gatewayName] \n      : Array.from(this.gateways.keys());\n\n    for (const name of gatewaysToTest) {\n      const gateway = this.gateways.get(name);\n      if (gateway) {\n        try {\n          results[name] = await gateway.healthCheck();\n        } catch (error) {\n          results[name] = {\n            status: 'unhealthy',\n            error: error instanceof Error ? error.message : 'Unknown error'\n          };\n        }\n      }\n    }\n\n    return results;\n  }\n\n  // Private helper methods\n  private mapPaymentMethodToEnum(method: PaymentMethod): PaymentMethod {\n    return method;\n  }\n\n  private mapGatewayStatusToPaymentStatus(gatewayStatus: string): PaymentStatus {\n    switch (gatewayStatus) {\n      case 'succeeded': return PaymentStatus.COMPLETED;\n      case 'pending': return PaymentStatus.PROCESSING;\n      case 'requires_action': return PaymentStatus.PENDING;\n      case 'canceled': return PaymentStatus.CANCELLED;\n      case 'failed':\n      default: return PaymentStatus.FAILED;\n    }\n  }\n\n  private async updateInvoicePaymentStatus(invoice: Invoice): Promise<void> {\n    // Calculate total payments for this invoice\n    const payments = await this.em.find(Payment, {\n      invoice: invoice.id,\n      status: PaymentStatus.COMPLETED\n    });\n\n    const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);\n    const totalRefunded = payments\n      .filter(p => p.status === PaymentStatus.REFUNDED || p.status === PaymentStatus.PARTIALLY_REFUNDED)\n      .reduce((sum, p) => {\n        const refunds = p.metadata?.refunds || [];\n        return sum + refunds.reduce((refundSum: number, refund: any) => refundSum + refund.amount, 0);\n      }, 0);\n\n    const netPaid = totalPaid - totalRefunded;\n\n    // Update invoice status based on payment amount\n    if (netPaid >= invoice.total) {\n      invoice.status = 'PAID';\n      invoice.paidAt = new Date();\n    } else if (netPaid > 0) {\n      invoice.status = 'PARTIALLY_PAID';\n    } else {\n      invoice.status = 'SENT'; // Reset to sent if all payments are refunded\n      invoice.paidAt = undefined;\n    }\n\n    await this.em.persistAndFlush(invoice);\n\n    logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Invoice payment status updated', {\n      invoiceId: invoice.id,\n      invoiceStatus: invoice.status,\n      totalPaid,\n      totalRefunded,\n      netPaid\n    });\n  }\n\n  private async processWebhookEvent(gatewayName: string, event: WebhookEvent): Promise<void> {\n    // Find payment by transaction ID from event metadata\n    const transactionId = event.data?.id || event.data?.object?.id;\n    if (!transactionId) {\n      logger.log(LogCategory.PAYMENT, LogLevel.WARN, 'No transaction ID found in webhook event', {\n        gateway: gatewayName,\n        eventType: event.type\n      });\n      return;\n    }\n\n    const payment = await this.em.findOne(Payment, {\n      processorTransactionId: transactionId,\n      paymentProcessor: gatewayName\n    }, {\n      populate: ['invoice']\n    });\n\n    if (!payment) {\n      logger.log(LogCategory.PAYMENT, LogLevel.WARN, 'Payment not found for webhook event', {\n        gateway: gatewayName,\n        transactionId,\n        eventType: event.type\n      });\n      return;\n    }\n\n    // Update payment based on event type\n    let statusChanged = false;\n    \n    switch (event.type) {\n      case 'payment_intent.succeeded':\n      case 'PAYMENT.CAPTURE.COMPLETED':\n        if (payment.status !== PaymentStatus.COMPLETED) {\n          payment.status = PaymentStatus.COMPLETED;\n          payment.processedAt = new Date();\n          statusChanged = true;\n        }\n        break;\n        \n      case 'payment_intent.payment_failed':\n      case 'PAYMENT.CAPTURE.DENIED':\n        if (payment.status !== PaymentStatus.FAILED) {\n          payment.status = PaymentStatus.FAILED;\n          payment.failureReason = 'Payment failed via webhook';\n          statusChanged = true;\n        }\n        break;\n        \n      case 'payment_intent.canceled':\n        if (payment.status !== PaymentStatus.CANCELLED) {\n          payment.status = PaymentStatus.CANCELLED;\n          statusChanged = true;\n        }\n        break;\n    }\n\n    if (statusChanged) {\n      await this.em.persistAndFlush(payment);\n      \n      // Update invoice status if payment is completed\n      if (payment.status === PaymentStatus.COMPLETED && payment.invoice) {\n        await this.updateInvoicePaymentStatus(payment.invoice);\n      }\n      \n      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Payment status updated via webhook', {\n        paymentId: payment.id,\n        newStatus: payment.status,\n        eventType: event.type\n      });\n    }\n  }\n}"