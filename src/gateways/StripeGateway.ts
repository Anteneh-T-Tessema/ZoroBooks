import Stripe from 'stripe';
import { 
  PaymentGateway, 
  PaymentRequest, 
  PaymentResponse, 
  RefundRequest, 
  RefundResponse,
  CustomerRequest,
  CustomerResponse,
  PaymentMethodRequest,
  PaymentMethodResponse,
  PaymentMethod,
  WebhookConfig,
  WebhookEvent
} from '../interfaces/PaymentGateway';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export interface StripeConfig {
  secretKey: string;
  publishableKey: string;
  webhookSecret?: string;
  apiVersion?: string;
}

export class StripeGateway extends PaymentGateway {
  private stripe: Stripe;
  private webhookSecret?: string;

  constructor(config: StripeConfig, isTestMode: boolean = false) {
    super(config, isTestMode);
    
    this.stripe = new Stripe(config.secretKey, {
      apiVersion: (config.apiVersion as any) || '2023-10-16',
      typescript: true
    });
    
    this.webhookSecret = config.webhookSecret;
  }

  async processPayment(request: PaymentRequest): Promise<PaymentResponse> {
    try {
      const paymentIntentData: Stripe.PaymentIntentCreateParams = {
        amount: Math.round(request.amount * 100), // Convert to cents
        currency: request.currency.toLowerCase(),
        description: request.description,
        metadata: request.metadata || {},
        capture_method: request.captureMethod || 'automatic',
        confirmation_method: request.confirmationMethod || 'automatic'
      };

      if (request.paymentMethodId) {
        paymentIntentData.payment_method = request.paymentMethodId;
        paymentIntentData.confirm = true;
      }

      if (request.customerId) {
        paymentIntentData.customer = request.customerId;
      }

      if (request.returnUrl) {
        paymentIntentData.return_url = request.returnUrl;
      }

      if (request.statementDescriptor) {
        paymentIntentData.statement_descriptor = request.statementDescriptor;
      }

      const paymentIntent = await this.stripe.paymentIntents.create(paymentIntentData);

      const response: PaymentResponse = {
        success: paymentIntent.status !== 'failed',
        transactionId: paymentIntent.id,
        status: this.mapStripeStatus(paymentIntent.status),
        amount: paymentIntent.amount / 100,
        currency: paymentIntent.currency.toUpperCase(),
        clientSecret: paymentIntent.client_secret || undefined,
        metadata: paymentIntent.metadata
      };

      // Handle fees calculation
      if (paymentIntent.charges?.data?.[0]) {
        const charge = paymentIntent.charges.data[0];
        response.fees = (charge.application_fee_amount || 0) / 100;
        response.netAmount = (charge.amount - (charge.application_fee_amount || 0)) / 100;
      }

      // Handle next actions
      if (paymentIntent.next_action) {
        response.nextAction = {
          type: paymentIntent.next_action.type,
          redirectUrl: paymentIntent.next_action.redirect_to_url?.url,
          useStripeSdk: paymentIntent.next_action.use_stripe_sdk !== undefined
        };
      }

      logger.log(LogLevel.INFO, LogCategory.PAYMENT, 'Stripe payment processed', undefined, undefined, {
        paymentIntentId: paymentIntent.id,
        status: paymentIntent.status,
        amount: request.amount,
        currency: request.currency
      });

      return response;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.PAYMENT, 'Stripe payment failed', undefined, error instanceof Error ? error : undefined, { error });
      
      return {
        success: false,
        status: 'failed',
        error: this.mapStripeError(error)
      };
    }
  }

  async refundPayment(request: RefundRequest): Promise<RefundResponse> {
    try {
      const refundData: Stripe.RefundCreateParams = {
        payment_intent: request.transactionId,
        metadata: request.metadata || {}
      };

      if (request.amount) {
        refundData.amount = Math.round(request.amount * 100);
      }

      if (request.reason) {
        refundData.reason = request.reason;
      }

      const refund = await this.stripe.refunds.create(refundData);

      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Stripe refund processed', {
        refundId: refund.id,
        paymentIntentId: request.transactionId,
        amount: refund.amount / 100
      });

      return {
        success: refund.status !== 'failed',
        refundId: refund.id,
        amount: refund.amount / 100,
        currency: refund.currency?.toUpperCase(),
        status: this.mapStripeRefundStatus(refund.status)
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Stripe refund failed', { error });
      
      return {
        success: false,
        status: 'failed',
        error: this.mapStripeError(error)
      };
    }
  }

  async getPaymentStatus(transactionId: string): Promise<PaymentResponse> {
    try {
      const paymentIntent = await this.stripe.paymentIntents.retrieve(transactionId);

      return {
        success: paymentIntent.status !== 'failed',
        transactionId: paymentIntent.id,
        status: this.mapStripeStatus(paymentIntent.status),
        amount: paymentIntent.amount / 100,
        currency: paymentIntent.currency.toUpperCase(),
        metadata: paymentIntent.metadata
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Failed to get Stripe payment status', { error });
      
      return {
        success: false,
        status: 'failed',
        error: this.mapStripeError(error)
      };
    }
  }

  async capturePayment(transactionId: string, amount?: number): Promise<PaymentResponse> {
    try {
      const captureData: Stripe.PaymentIntentCaptureParams = {};
      
      if (amount) {
        captureData.amount_to_capture = Math.round(amount * 100);
      }

      const paymentIntent = await this.stripe.paymentIntents.capture(transactionId, captureData);

      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Stripe payment captured', {
        paymentIntentId: transactionId,
        amount: amount || paymentIntent.amount / 100
      });

      return {
        success: true,
        transactionId: paymentIntent.id,
        status: this.mapStripeStatus(paymentIntent.status),
        amount: paymentIntent.amount / 100,
        currency: paymentIntent.currency.toUpperCase()
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Stripe payment capture failed', { error });
      
      return {
        success: false,
        status: 'failed',
        error: this.mapStripeError(error)
      };
    }
  }

  async cancelPayment(transactionId: string): Promise<PaymentResponse> {
    try {
      const paymentIntent = await this.stripe.paymentIntents.cancel(transactionId);

      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Stripe payment canceled', {
        paymentIntentId: transactionId
      });

      return {
        success: true,
        transactionId: paymentIntent.id,
        status: this.mapStripeStatus(paymentIntent.status),
        amount: paymentIntent.amount / 100,
        currency: paymentIntent.currency.toUpperCase()
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Stripe payment cancellation failed', { error });
      
      return {
        success: false,
        status: 'failed',
        error: this.mapStripeError(error)
      };
    }
  }

  async createCustomer(request: CustomerRequest): Promise<CustomerResponse> {
    try {
      const customer = await this.stripe.customers.create({
        email: request.email,
        name: request.name,
        phone: request.phone,
        description: request.description,
        metadata: request.metadata || {}
      });

      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Stripe customer created', {
        customerId: customer.id,
        email: request.email
      });

      return {
        success: true,
        customerId: customer.id
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Stripe customer creation failed', { error });
      
      return {
        success: false,
        error: this.mapStripeError(error)
      };
    }
  }

  async getCustomer(customerId: string): Promise<CustomerResponse> {
    try {
      const customer = await this.stripe.customers.retrieve(customerId);

      if (customer.deleted) {
        return {
          success: false,
          error: {
            code: 'customer_deleted',
            message: 'Customer has been deleted',
            type: 'invalid_request_error'
          }
        };
      }

      return {
        success: true,
        customerId: customer.id
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Failed to get Stripe customer', { error });
      
      return {
        success: false,
        error: this.mapStripeError(error)
      };
    }
  }

  async updateCustomer(customerId: string, updates: Partial<CustomerRequest>): Promise<CustomerResponse> {
    try {
      const updateData: Stripe.CustomerUpdateParams = {};
      
      if (updates.email) updateData.email = updates.email;
      if (updates.name) updateData.name = updates.name;
      if (updates.phone) updateData.phone = updates.phone;
      if (updates.description) updateData.description = updates.description;
      if (updates.metadata) updateData.metadata = updates.metadata;

      await this.stripe.customers.update(customerId, updateData);

      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Stripe customer updated', {
        customerId
      });

      return {
        success: true,
        customerId
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Stripe customer update failed', { error });
      
      return {
        success: false,
        error: this.mapStripeError(error)
      };
    }
  }

  async deleteCustomer(customerId: string): Promise<{ success: boolean; error?: any }> {
    try {
      await this.stripe.customers.del(customerId);

      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Stripe customer deleted', {
        customerId
      });

      return { success: true };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Stripe customer deletion failed', { error });
      
      return {
        success: false,
        error: this.mapStripeError(error)
      };
    }
  }

  async addPaymentMethod(request: PaymentMethodRequest): Promise<PaymentMethodResponse> {
    try {
      let paymentMethod: Stripe.PaymentMethod;

      if (request.type === 'card' && request.card) {
        paymentMethod = await this.stripe.paymentMethods.create({
          type: 'card',
          card: {
            number: request.card.number,
            exp_month: request.card.expMonth,
            exp_year: request.card.expYear,
            cvc: request.card.cvc
          },
          billing_details: {
            name: request.card.holderName
          }
        });
      } else {
        throw new Error('Unsupported payment method type');
      }

      // Attach to customer
      await this.stripe.paymentMethods.attach(paymentMethod.id, {
        customer: request.customerId
      });

      // Set as default if requested
      if (request.setAsDefault) {
        await this.stripe.customers.update(request.customerId, {
          invoice_settings: {
            default_payment_method: paymentMethod.id
          }
        });
      }

      const mappedPaymentMethod = this.mapStripePaymentMethod(paymentMethod);

      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Stripe payment method added', {
        paymentMethodId: paymentMethod.id,
        customerId: request.customerId,
        type: request.type
      });

      return {
        success: true,
        paymentMethod: mappedPaymentMethod
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Stripe payment method creation failed', { error });
      
      return {
        success: false,
        error: this.mapStripeError(error)
      };
    }
  }

  async getPaymentMethods(customerId: string): Promise<{ success: boolean; paymentMethods?: PaymentMethod[]; error?: any }> {
    try {
      const paymentMethods = await this.stripe.paymentMethods.list({
        customer: customerId,
        type: 'card'
      });

      const mappedMethods = paymentMethods.data.map(pm => this.mapStripePaymentMethod(pm));

      return {
        success: true,
        paymentMethods: mappedMethods
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Failed to get Stripe payment methods', { error });
      
      return {
        success: false,
        error: this.mapStripeError(error)
      };
    }
  }

  async deletePaymentMethod(paymentMethodId: string): Promise<{ success: boolean; error?: any }> {
    try {
      await this.stripe.paymentMethods.detach(paymentMethodId);

      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Stripe payment method deleted', {
        paymentMethodId
      });

      return { success: true };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Stripe payment method deletion failed', { error });
      
      return {
        success: false,
        error: this.mapStripeError(error)
      };
    }
  }

  async setDefaultPaymentMethod(customerId: string, paymentMethodId: string): Promise<{ success: boolean; error?: any }> {
    try {
      await this.stripe.customers.update(customerId, {
        invoice_settings: {
          default_payment_method: paymentMethodId
        }
      });

      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Stripe default payment method set', {
        customerId,
        paymentMethodId
      });

      return { success: true };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Failed to set default Stripe payment method', { error });
      
      return {
        success: false,
        error: this.mapStripeError(error)
      };
    }
  }  async
 setupWebhook(config: WebhookConfig): Promise<{ success: boolean; webhookId?: string; error?: any }> {
    try {
      const endpoint = await this.stripe.webhookEndpoints.create({
        url: config.url,
        enabled_events: config.events as Stripe.WebhookEndpointCreateParams.EnabledEvent[]
      });

      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Stripe webhook endpoint created', {
        webhookId: endpoint.id,
        url: config.url,
        events: config.events
      });

      return {
        success: true,
        webhookId: endpoint.id
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Stripe webhook setup failed', { error });
      
      return {
        success: false,
        error: this.mapStripeError(error)
      };
    }
  }

  async verifyWebhook(payload: string, signature: string, secret: string): Promise<WebhookEvent | null> {
    try {
      const event = this.stripe.webhooks.constructEvent(payload, signature, secret);
      
      return {
        id: event.id,
        type: event.type,
        data: event.data,
        created: event.created,
        livemode: event.livemode,
        pendingWebhooks: event.pending_webhooks,
        request: event.request ? {
          id: event.request.id,
          idempotencyKey: event.request.idempotency_key
        } : undefined
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Stripe webhook verification failed', { error });
      return null;
    }
  }

  async handleWebhook(event: WebhookEvent): Promise<void> {
    logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Processing Stripe webhook', {
      eventId: event.id,
      eventType: event.type
    });

    switch (event.type) {
      case 'payment_intent.succeeded':
        await this.handlePaymentSucceeded(event.data.object);
        break;
      case 'payment_intent.payment_failed':
        await this.handlePaymentFailed(event.data.object);
        break;
      case 'payment_intent.requires_action':
        await this.handlePaymentRequiresAction(event.data.object);
        break;
      case 'charge.dispute.created':
        await this.handleChargeDispute(event.data.object);
        break;
      default:
        logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Unhandled Stripe webhook event', {
          eventType: event.type
        });
    }
  }

  // Utility methods
  validateConfig(): boolean {
    return !!(this.config.secretKey && this.config.publishableKey);
  }

  getGatewayName(): string {
    return 'Stripe';
  }

  getSupportedCurrencies(): string[] {
    return [
      'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CHF', 'CNY', 'INR', 'BRL',
      'MXN', 'ZAR', 'SGD', 'HKD', 'NOK', 'SEK', 'DKK', 'PLN', 'CZK', 'HUF'
    ];
  }

  getSupportedCountries(): string[] {
    return [
      'US', 'CA', 'GB', 'AU', 'AT', 'BE', 'BG', 'BR', 'CH', 'CY', 'CZ', 'DE',
      'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HK', 'HR', 'HU', 'IE', 'IN', 'IT',
      'JP', 'LT', 'LU', 'LV', 'MT', 'MX', 'MY', 'NL', 'NO', 'NZ', 'PL', 'PT',
      'RO', 'SE', 'SG', 'SI', 'SK', 'TH', 'TT', 'UY'
    ];
  }

  getMinimumAmount(currency: string): number {
    const minimums: Record<string, number> = {
      'USD': 0.50,
      'EUR': 0.50,
      'GBP': 0.30,
      'CAD': 0.50,
      'AUD': 0.50,
      'JPY': 50,
      'CHF': 0.50,
      'CNY': 3.00,
      'INR': 0.50,
      'BRL': 0.50
    };
    return minimums[currency.toUpperCase()] || 0.50;
  }

  getMaximumAmount(currency: string): number {
    // Stripe's maximum charge amount varies by currency
    const maximums: Record<string, number> = {
      'USD': 999999.99,
      'EUR': 999999.99,
      'GBP': 999999.99,
      'CAD': 999999.99,
      'AUD': 999999.99,
      'JPY': 99999999,
      'CHF': 999999.99,
      'CNY': 9999999.99,
      'INR': 999999.99,
      'BRL': 999999.99
    };
    return maximums[currency.toUpperCase()] || 999999.99;
  }

  calculateFees(amount: number, currency: string): { fixed: number; percentage: number; total: number } {
    // Stripe's standard pricing (varies by region and volume)
    const fixed = 0.30; // $0.30 fixed fee for most currencies
    const percentage = 0.029; // 2.9% for most cards
    
    const percentageFee = amount * percentage;
    const total = fixed + percentageFee;

    return {
      fixed,
      percentage: percentageFee,
      total
    };
  }

  async healthCheck(): Promise<{ status: 'healthy' | 'unhealthy'; details: any }> {
    try {
      // Test API connectivity by retrieving account information
      const account = await this.stripe.accounts.retrieve();
      
      return {
        status: 'healthy',
        details: {
          accountId: account.id,
          country: account.country,
          currency: account.default_currency,
          chargesEnabled: account.charges_enabled,
          payoutsEnabled: account.payouts_enabled,
          timestamp: new Date().toISOString()
        }
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        details: {
          error: error instanceof Error ? error.message : 'Unknown error',
          timestamp: new Date().toISOString()
        }
      };
    }
  }

  // Private helper methods
  private mapStripeStatus(status: string): 'succeeded' | 'pending' | 'failed' | 'canceled' | 'requires_action' {
    switch (status) {
      case 'succeeded': return 'succeeded';
      case 'processing': return 'pending';
      case 'requires_payment_method':
      case 'requires_confirmation':
      case 'requires_action': return 'requires_action';
      case 'canceled': return 'canceled';
      case 'failed':
      default: return 'failed';
    }
  }

  private mapStripeRefundStatus(status: string): 'succeeded' | 'pending' | 'failed' | 'canceled' {
    switch (status) {
      case 'succeeded': return 'succeeded';
      case 'pending': return 'pending';
      case 'failed': return 'failed';
      case 'canceled': return 'canceled';
      default: return 'failed';
    }
  }

  private mapStripePaymentMethod(pm: Stripe.PaymentMethod): PaymentMethod {
    return {
      id: pm.id,
      type: pm.type as 'card' | 'bank_account' | 'digital_wallet',
      last4: pm.card?.last4,
      brand: pm.card?.brand,
      expiryMonth: pm.card?.exp_month,
      expiryYear: pm.card?.exp_year,
      holderName: pm.billing_details?.name || undefined,
      isDefault: false, // This would need to be determined from customer's default payment method
      metadata: pm.metadata
    };
  }

  private mapStripeError(error: any): { code: string; message: string; type: string } {
    if (error.type === 'StripeError') {
      return {
        code: error.code || 'unknown_error',
        message: error.message || 'An unknown error occurred',
        type: error.type || 'api_error'
      };
    }

    return {
      code: 'unknown_error',
      message: error.message || 'An unknown error occurred',
      type: 'api_error'
    };
  }

  // Webhook event handlers
  private async handlePaymentSucceeded(paymentIntent: any): Promise<void> {
    logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Payment succeeded webhook received', {
      paymentIntentId: paymentIntent.id,
      amount: paymentIntent.amount / 100,
      currency: paymentIntent.currency
    });
    // Implementation would update payment status in database
  }

  private async handlePaymentFailed(paymentIntent: any): Promise<void> {
    logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Payment failed webhook received', {
      paymentIntentId: paymentIntent.id,
      lastPaymentError: paymentIntent.last_payment_error
    });
    // Implementation would update payment status in database
  }

  private async handlePaymentRequiresAction(paymentIntent: any): Promise<void> {
    logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Payment requires action webhook received', {
      paymentIntentId: paymentIntent.id,
      nextAction: paymentIntent.next_action
    });
    // Implementation would handle required actions
  }

  private async handleChargeDispute(dispute: any): Promise<void> {
    logger.log(LogCategory.PAYMENT, LogLevel.WARN, 'Charge dispute webhook received', {
      disputeId: dispute.id,
      chargeId: dispute.charge,
      amount: dispute.amount / 100,
      reason: dispute.reason
    });
    // Implementation would handle dispute process
  }
}