import { EntityManager } from '@mikro-orm/core';
import { Payment, PaymentStatus, PaymentMethod } from '../models/Payment';
import { Invoice } from '../models/Invoice';
import { Customer } from '../models/Customer';
import { PaymentService } from './PaymentService';
import { PaymentSecurityService } from './PaymentSecurityService';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export interface PaymentRetryConfig {
  maxRetries: number;
  retryDelayMinutes: number[];
  retryableStatuses: PaymentStatus[];
  retryableErrorCodes: string[];
}

export interface PartialPaymentConfig {
  allowPartialPayments: boolean;
  minimumPartialAmount: number;
  maximumPartialPayments: number;
}

export interface PaymentProcessingResult {
  success: boolean;
  payment?: Payment;
  status: PaymentStatus;
  retryAttempt?: number;
  nextRetryAt?: Date;
  error?: string;
  requiresAction?: boolean;
  actionUrl?: string;
}

export interface PaymentRetryAttempt {
  attemptNumber: number;
  attemptedAt: Date;
  status: PaymentStatus;
  error?: string;
  gatewayResponse?: any;
}

export interface PaymentStatusUpdate {
  paymentId: string;
  oldStatus: PaymentStatus;
  newStatus: PaymentStatus;
  updatedAt: Date;
  reason: string;
  metadata?: Record<string, any>;
}

export class PaymentProcessingService {
  private retryConfig: PaymentRetryConfig;
  private partialPaymentConfig: PartialPaymentConfig;
  private paymentService: PaymentService;
  private securityService: PaymentSecurityService;

  constructor(private em: EntityManager) {
    this.retryConfig = {
      maxRetries: 3,
      retryDelayMinutes: [5, 30, 120], // 5 min, 30 min, 2 hours
      retryableStatuses: [PaymentStatus.FAILED, PaymentStatus.PENDING],
      retryableErrorCodes: [
        'card_declined',
        'insufficient_funds',
        'processing_error',
        'network_error',
        'temporary_failure'
      ]
    };

    this.partialPaymentConfig = {
      allowPartialPayments: true,
      minimumPartialAmount: 1.00,
      maximumPartialPayments: 5
    };

    // Initialize services (in a real implementation, these would be injected)
    this.paymentService = new PaymentService(em, {
      stripe: {
        secretKey: process.env.STRIPE_SECRET_KEY || '',
        publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || '',
        webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || ''
      },
      paypal: {
        clientId: process.env.PAYPAL_CLIENT_ID || '',
        clientSecret: process.env.PAYPAL_CLIENT_SECRET || '',
        environment: (process.env.PAYPAL_ENVIRONMENT as 'sandbox' | 'live') || 'sandbox'
      },
      defaultGateway: 'stripe',
      enabledGateways: ['stripe', 'paypal']
    });

    this.securityService = new PaymentSecurityService(em);
  }

  /**
   * Process payment with automatic retry logic
   */
  async processPaymentWithRetry(
    customerId: string,
    amount: number,
    currency: string,
    invoiceId?: string,
    paymentMethodToken?: string,
    gateway?: 'stripe' | 'paypal'
  ): Promise<PaymentProcessingResult> {
    try {
      // Perform fraud detection first
      const fraudResult = await this.securityService.detectFraud({
        amount,
        currency,
        customerId,
        paymentMethodToken,
        metadata: { invoiceId }
      });

      if (fraudResult.shouldBlock) {
        logger.log(LogLevel.WARN, LogCategory.SECURITY, 'Payment blocked due to fraud detection', undefined, undefined, {
          customerId,
          amount,
          riskScore: fraudResult.riskScore,
          flags: fraudResult.flags
        });

        return {
          success: false,
          status: PaymentStatus.FAILED,
          error: 'Payment blocked due to security concerns'
        };
      }

      // Create initial payment attempt
      const paymentResult = await this.paymentService.createPayment({
        customerId,
        amount,
        currency,
        invoiceId,
        gateway,
        metadata: {
          fraudRiskScore: fraudResult.riskScore,
          fraudFlags: fraudResult.flags,
          retryAttempt: 1
        }
      });

      if (!paymentResult.success || !paymentResult.payment) {
        return {
          success: false,
          status: PaymentStatus.FAILED,
          error: paymentResult.error
        };
      }

      const payment = paymentResult.payment;

      // If payment requires action, return immediately
      if (paymentResult.requiresAction) {
        return {
          success: true,
          payment,
          status: payment.status,
          requiresAction: true,
          actionUrl: paymentResult.redirectUrl
        };
      }

      // If payment succeeded, return success
      if (payment.status === PaymentStatus.COMPLETED) {
        await this.recordPaymentStatusUpdate(payment.id, PaymentStatus.PENDING, PaymentStatus.COMPLETED, 'Payment completed successfully');
        return {
          success: true,
          payment,
          status: PaymentStatus.COMPLETED
        };
      }

      // If payment failed and is retryable, schedule retry
      if (this.isRetryablePayment(payment)) {
        const nextRetryAt = await this.schedulePaymentRetry(payment);
        
        return {
          success: false,
          payment,
          status: payment.status,
          retryAttempt: 1,
          nextRetryAt,
          error: payment.failureReason || 'Payment failed, retry scheduled'
        };
      }

      return {
        success: false,
        payment,
        status: payment.status,
        error: payment.failureReason || 'Payment failed'
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.PAYMENT, 'Payment processing failed', undefined, error instanceof Error ? error : undefined, {
        customerId,
        amount,
        currency
      });

      return {
        success: false,
        status: PaymentStatus.FAILED,
        error: error instanceof Error ? error.message : 'Payment processing failed'
      };
    }
  }

  /**
   * Process partial payment
   */
  async processPartialPayment(
    invoiceId: string,
    amount: number,
    customerId: string,
    paymentMethodToken?: string,
    gateway?: 'stripe' | 'paypal'
  ): Promise<PaymentProcessingResult> {
    try {
      // Get invoice and validate partial payment
      const invoice = await this.em.findOne(Invoice, { id: invoiceId });
      if (!invoice) {
        return {
          success: false,
          status: PaymentStatus.FAILED,
          error: 'Invoice not found'
        };
      }

      // Check if partial payments are allowed
      if (!this.partialPaymentConfig.allowPartialPayments) {
        return {
          success: false,
          status: PaymentStatus.FAILED,
          error: 'Partial payments are not allowed'
        };
      }

      // Validate partial payment amount
      if (amount < this.partialPaymentConfig.minimumPartialAmount) {
        return {
          success: false,
          status: PaymentStatus.FAILED,
          error: `Minimum partial payment amount is ${this.partialPaymentConfig.minimumPartialAmount}`
        };
      }

      // Check existing partial payments
      const existingPayments = await this.em.find(Payment, {
        invoice: invoiceId,
        status: PaymentStatus.COMPLETED
      });

      const totalPaid = existingPayments.reduce((sum, p) => sum + p.amount, 0);
      const remainingAmount = invoice.total - totalPaid;

      if (amount > remainingAmount) {
        return {
          success: false,
          status: PaymentStatus.FAILED,
          error: `Payment amount exceeds remaining balance of ${remainingAmount}`
        };
      }

      // Check maximum partial payments limit
      if (existingPayments.length >= this.partialPaymentConfig.maximumPartialPayments) {
        return {
          success: false,
          status: PaymentStatus.FAILED,
          error: `Maximum number of partial payments (${this.partialPaymentConfig.maximumPartialPayments}) reached`
        };
      }

      // Process the partial payment
      const result = await this.processPaymentWithRetry(
        customerId,
        amount,
        invoice.currency,
        invoiceId,
        paymentMethodToken,
        gateway
      );

      if (result.success && result.payment) {
        // Update invoice status based on total payments
        const newTotalPaid = totalPaid + amount;
        if (newTotalPaid >= invoice.total) {
          invoice.status = 'PAID';
          invoice.paidAt = new Date();
        } else {
          invoice.status = 'PARTIALLY_PAID';
        }

        await this.em.persistAndFlush(invoice);

        logger.log(LogLevel.INFO, LogCategory.PAYMENT, 'Partial payment processed', undefined, undefined, {
          invoiceId,
          paymentAmount: amount,
          totalPaid: newTotalPaid,
          remainingAmount: invoice.total - newTotalPaid,
          invoiceStatus: invoice.status
        });
      }\n\n      return result;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.PAYMENT, 'Partial payment processing failed', undefined, error instanceof Error ? error : undefined, {
        invoiceId,
        amount,
        customerId
      });

      return {
        success: false,
        status: PaymentStatus.FAILED,
        error: error instanceof Error ? error.message : 'Partial payment processing failed'
      };
    }\n  }\n\n  /**\n   * Retry failed payment\n   */\n  async retryFailedPayment(paymentId: string): Promise<PaymentProcessingResult> {\n    try {\n      const payment = await this.em.findOne(Payment, { id: paymentId }, {\n        populate: ['customer', 'invoice']\n      });\n\n      if (!payment) {\n        return {\n          success: false,\n          status: PaymentStatus.FAILED,\n          error: 'Payment not found'\n        };\n      }\n\n      if (!this.isRetryablePayment(payment)) {\n        return {\n          success: false,\n          status: payment.status,\n          error: 'Payment is not retryable'\n        };\n      }\n\n      // Get retry attempts from metadata\n      const retryAttempts = payment.metadata?.retryAttempts || [];\n      const currentAttempt = retryAttempts.length + 1;\n\n      if (currentAttempt > this.retryConfig.maxRetries) {\n        payment.status = PaymentStatus.FAILED;\n        payment.failureReason = 'Maximum retry attempts exceeded';\n        await this.em.persistAndFlush(payment);\n\n        return {\n          success: false,\n          status: PaymentStatus.FAILED,\n          error: 'Maximum retry attempts exceeded'\n        };\n      }\n\n      // Attempt to process payment again\n      const retryResult = await this.paymentService.createPayment({\n        customerId: payment.customer.id,\n        amount: payment.amount,\n        currency: payment.currency,\n        invoiceId: payment.invoice?.id,\n        gateway: payment.paymentProcessor as 'stripe' | 'paypal',\n        metadata: {\n          ...payment.metadata,\n          retryAttempt: currentAttempt,\n          originalPaymentId: payment.id\n        }\n      });\n\n      // Record retry attempt\n      const retryAttempt: PaymentRetryAttempt = {\n        attemptNumber: currentAttempt,\n        attemptedAt: new Date(),\n        status: retryResult.payment?.status || PaymentStatus.FAILED,\n        error: retryResult.error,\n        gatewayResponse: retryResult.payment?.metadata\n      };\n\n      retryAttempts.push(retryAttempt);\n      payment.metadata = {\n        ...payment.metadata,\n        retryAttempts\n      };\n\n      if (retryResult.success && retryResult.payment) {\n        // Update original payment with successful retry\n        payment.status = retryResult.payment.status;\n        payment.processorTransactionId = retryResult.payment.processorTransactionId;\n        payment.processedAt = retryResult.payment.processedAt;\n        payment.processorFee = retryResult.payment.processorFee;\n        payment.netAmount = retryResult.payment.netAmount;\n        payment.failureReason = undefined;\n\n        await this.recordPaymentStatusUpdate(\n          payment.id,\n          PaymentStatus.FAILED,\n          payment.status,\n          `Payment retry ${currentAttempt} successful`\n        );\n      } else {\n        // Schedule next retry if attempts remaining\n        if (currentAttempt < this.retryConfig.maxRetries) {\n          const nextRetryAt = await this.schedulePaymentRetry(payment, currentAttempt);\n          \n          logger.log(LogLevel.INFO, LogCategory.PAYMENT, 'Payment retry failed, next retry scheduled', undefined, undefined, {\n            paymentId,\n            attemptNumber: currentAttempt,\n            nextRetryAt: nextRetryAt.toISOString()\n          });\n        }\n      }\n\n      await this.em.persistAndFlush(payment);\n\n      return {\n        success: retryResult.success,\n        payment,\n        status: payment.status,\n        retryAttempt: currentAttempt,\n        error: retryResult.error\n      };\n\n    } catch (error) {\n      logger.log(LogLevel.ERROR, LogCategory.PAYMENT, 'Payment retry failed', undefined, error instanceof Error ? error : undefined, {\n        paymentId\n      });\n\n      return {\n        success: false,\n        status: PaymentStatus.FAILED,\n        error: error instanceof Error ? error.message : 'Payment retry failed'\n      };\n    }\n  }\n\n  /**\n   * Update payment status with tracking\n   */\n  async updatePaymentStatus(\n    paymentId: string,\n    newStatus: PaymentStatus,\n    reason: string,\n    metadata?: Record<string, any>\n  ): Promise<{ success: boolean; error?: string }> {\n    try {\n      const payment = await this.em.findOne(Payment, { id: paymentId });\n      if (!payment) {\n        return {\n          success: false,\n          error: 'Payment not found'\n        };\n      }\n\n      const oldStatus = payment.status;\n      payment.status = newStatus;\n      payment.updatedAt = new Date();\n\n      if (newStatus === PaymentStatus.COMPLETED && !payment.processedAt) {\n        payment.processedAt = new Date();\n      }\n\n      if (metadata) {\n        payment.metadata = {\n          ...payment.metadata,\n          ...metadata\n        };\n      }\n\n      await this.em.persistAndFlush(payment);\n      await this.recordPaymentStatusUpdate(paymentId, oldStatus, newStatus, reason, metadata);\n\n      return { success: true };\n\n    } catch (error) {\n      logger.log(LogLevel.ERROR, LogCategory.PAYMENT, 'Payment status update failed', undefined, error instanceof Error ? error : undefined, {\n        paymentId,\n        newStatus,\n        reason\n      });\n\n      return {\n        success: false,\n        error: error instanceof Error ? error.message : 'Status update failed'\n      };\n    }\n  }\n\n  /**\n   * Get payment processing statistics\n   */\n  async getPaymentProcessingStats(organizationId: string, days: number = 30): Promise<{\n    totalPayments: number;\n    successfulPayments: number;\n    failedPayments: number;\n    retrySuccessRate: number;\n    averageProcessingTime: number;\n    partialPayments: number;\n    fraudBlocked: number;\n    statusBreakdown: Record<PaymentStatus, number>;\n  }> {\n    const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);\n    \n    const payments = await this.em.find(Payment, {\n      organization: organizationId,\n      createdAt: { $gte: startDate }\n    });\n\n    const totalPayments = payments.length;\n    const successfulPayments = payments.filter(p => p.status === PaymentStatus.COMPLETED).length;\n    const failedPayments = payments.filter(p => p.status === PaymentStatus.FAILED).length;\n    const partialPayments = payments.filter(p => p.invoice && p.amount < p.invoice.total).length;\n    const fraudBlocked = payments.filter(p => p.metadata?.fraudBlocked).length;\n\n    // Calculate retry success rate\n    const retriedPayments = payments.filter(p => p.metadata?.retryAttempts?.length > 0);\n    const successfulRetries = retriedPayments.filter(p => p.status === PaymentStatus.COMPLETED).length;\n    const retrySuccessRate = retriedPayments.length > 0 ? (successfulRetries / retriedPayments.length) * 100 : 0;\n\n    // Calculate average processing time\n    const completedPayments = payments.filter(p => p.status === PaymentStatus.COMPLETED && p.processedAt);\n    const totalProcessingTime = completedPayments.reduce((sum, p) => {\n      return sum + (p.processedAt!.getTime() - p.createdAt.getTime());\n    }, 0);\n    const averageProcessingTime = completedPayments.length > 0 ? totalProcessingTime / completedPayments.length : 0;\n\n    // Status breakdown\n    const statusBreakdown: Record<PaymentStatus, number> = {\n      [PaymentStatus.PENDING]: 0,\n      [PaymentStatus.PROCESSING]: 0,\n      [PaymentStatus.COMPLETED]: 0,\n      [PaymentStatus.FAILED]: 0,\n      [PaymentStatus.CANCELLED]: 0,\n      [PaymentStatus.REFUNDED]: 0,\n      [PaymentStatus.PARTIALLY_REFUNDED]: 0\n    };\n\n    payments.forEach(p => {\n      statusBreakdown[p.status]++;\n    });\n\n    return {\n      totalPayments,\n      successfulPayments,\n      failedPayments,\n      retrySuccessRate,\n      averageProcessingTime: Math.round(averageProcessingTime / 1000), // Convert to seconds\n      partialPayments,\n      fraudBlocked,\n      statusBreakdown\n    };\n  }\n\n  // Private helper methods\n  private isRetryablePayment(payment: Payment): boolean {\n    if (!this.retryConfig.retryableStatuses.includes(payment.status)) {\n      return false;\n    }\n\n    const retryAttempts = payment.metadata?.retryAttempts || [];\n    if (retryAttempts.length >= this.retryConfig.maxRetries) {\n      return false;\n    }\n\n    // Check if error is retryable\n    if (payment.failureReason) {\n      const isRetryableError = this.retryConfig.retryableErrorCodes.some(code => \n        payment.failureReason!.toLowerCase().includes(code)\n      );\n      if (!isRetryableError) {\n        return false;\n      }\n    }\n\n    return true;\n  }\n\n  private async schedulePaymentRetry(payment: Payment, attemptNumber: number = 1): Promise<Date> {\n    const delayIndex = Math.min(attemptNumber - 1, this.retryConfig.retryDelayMinutes.length - 1);\n    const delayMinutes = this.retryConfig.retryDelayMinutes[delayIndex];\n    const nextRetryAt = new Date(Date.now() + delayMinutes * 60 * 1000);\n\n    // Update payment metadata with retry schedule\n    payment.metadata = {\n      ...payment.metadata,\n      nextRetryAt: nextRetryAt.toISOString(),\n      retryScheduled: true\n    };\n\n    await this.em.persistAndFlush(payment);\n\n    logger.log(LogLevel.INFO, LogCategory.PAYMENT, 'Payment retry scheduled', undefined, undefined, {\n      paymentId: payment.id,\n      attemptNumber,\n      nextRetryAt: nextRetryAt.toISOString(),\n      delayMinutes\n    });\n\n    return nextRetryAt;\n  }\n\n  private async recordPaymentStatusUpdate(\n    paymentId: string,\n    oldStatus: PaymentStatus,\n    newStatus: PaymentStatus,\n    reason: string,\n    metadata?: Record<string, any>\n  ): Promise<void> {\n    const statusUpdate: PaymentStatusUpdate = {\n      paymentId,\n      oldStatus,\n      newStatus,\n      updatedAt: new Date(),\n      reason,\n      metadata\n    };\n\n    logger.log(LogLevel.INFO, LogCategory.AUDIT, 'Payment status updated', undefined, undefined, statusUpdate);\n\n    // In production, this would also be stored in a separate audit table\n  }\n}"