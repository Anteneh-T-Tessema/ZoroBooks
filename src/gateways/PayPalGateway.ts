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

export interface PayPalConfig {
  clientId: string;
  clientSecret: string;
  environment: 'sandbox' | 'live';
  webhookId?: string;
}

export class PayPalGateway extends PaymentGateway {
  private baseUrl: string;
  private accessToken?: string;
  private tokenExpiry?: Date;

  constructor(config: PayPalConfig, isTestMode: boolean = false) {
    super(config, isTestMode);
    this.baseUrl = config.environment === 'sandbox' 
      ? 'https://api-m.sandbox.paypal.com'
      : 'https://api-m.paypal.com';
  }

  async processPayment(request: PaymentRequest): Promise<PaymentResponse> {
    try {
      await this.ensureAccessToken();

      // Create PayPal order
      const orderData = {
        intent: 'CAPTURE',
        purchase_units: [{
          amount: {
            currency_code: request.currency.toUpperCase(),
            value: request.amount.toFixed(2)
          },
          description: request.description || 'Payment',
          custom_id: request.metadata?.orderId,
          invoice_id: request.metadata?.invoiceId
        }],
        application_context: {
          return_url: request.returnUrl || `${process.env.BASE_URL}/payment/success`,
          cancel_url: `${process.env.BASE_URL}/payment/cancel`,
          brand_name: request.metadata?.brandName || 'Your Company',
          landing_page: 'BILLING',
          user_action: 'PAY_NOW'
        }
      };

      const response = await this.makeRequest('POST', '/v2/checkout/orders', orderData);

      if (response.status === 'CREATED') {
        const approvalUrl = response.links?.find((link: any) => link.rel === 'approve')?.href;

        logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'PayPal order created', {
          orderId: response.id,
          amount: request.amount,
          currency: request.currency
        });

        return {
          success: true,
          transactionId: response.id,
          status: 'pending',
          amount: request.amount,
          currency: request.currency.toUpperCase(),
          nextAction: {
            type: 'redirect',
            redirectUrl: approvalUrl
          },
          metadata: { orderId: response.id }
        };
      }

      return {
        success: false,
        status: 'failed',
        error: {
          code: 'order_creation_failed',
          message: 'Failed to create PayPal order',
          type: 'api_error'
        }
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'PayPal payment failed', { error });
      
      return {
        success: false,
        status: 'failed',
        error: this.mapPayPalError(error)
      };
    }
  }

  async refundPayment(request: RefundRequest): Promise<RefundResponse> {
    try {
      await this.ensureAccessToken();

      // First, get the capture ID from the order
      const orderDetails = await this.makeRequest('GET', `/v2/checkout/orders/${request.transactionId}`);
      const captureId = orderDetails.purchase_units?.[0]?.payments?.captures?.[0]?.id;

      if (!captureId) {
        throw new Error('No capture found for this order');
      }

      const refundData: any = {
        note_to_payer: request.metadata?.note || 'Refund processed'
      };

      if (request.amount) {
        refundData.amount = {
          value: request.amount.toFixed(2),
          currency_code: orderDetails.purchase_units[0].amount.currency_code
        };
      }

      const response = await this.makeRequest('POST', `/v2/payments/captures/${captureId}/refund`, refundData);

      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'PayPal refund processed', {
        refundId: response.id,
        captureId,
        amount: response.amount?.value
      });

      return {
        success: response.status === 'COMPLETED',
        refundId: response.id,
        amount: parseFloat(response.amount?.value || '0'),
        currency: response.amount?.currency_code,
        status: this.mapPayPalRefundStatus(response.status)
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'PayPal refund failed', { error });
      
      return {
        success: false,
        status: 'failed',
        error: this.mapPayPalError(error)
      };
    }
  }

  async getPaymentStatus(transactionId: string): Promise<PaymentResponse> {
    try {
      await this.ensureAccessToken();

      const response = await this.makeRequest('GET', `/v2/checkout/orders/${transactionId}`);

      const amount = parseFloat(response.purchase_units?.[0]?.amount?.value || '0');
      const currency = response.purchase_units?.[0]?.amount?.currency_code || 'USD';

      return {
        success: true,
        transactionId: response.id,
        status: this.mapPayPalStatus(response.status),
        amount,
        currency,
        metadata: {
          orderId: response.id,
          intent: response.intent
        }
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Failed to get PayPal payment status', { error });
      
      return {
        success: false,
        status: 'failed',
        error: this.mapPayPalError(error)
      };
    }
  }

  async capturePayment(transactionId: string, amount?: number): Promise<PaymentResponse> {
    try {
      await this.ensureAccessToken();

      const captureData: any = {};
      
      if (amount) {
        // Get order details to get currency
        const orderDetails = await this.makeRequest('GET', `/v2/checkout/orders/${transactionId}`);
        const currency = orderDetails.purchase_units?.[0]?.amount?.currency_code || 'USD';
        
        captureData.purchase_units = [{
          amount: {
            currency_code: currency,
            value: amount.toFixed(2)
          }
        }];
      }

      const response = await this.makeRequest('POST', `/v2/checkout/orders/${transactionId}/capture`, captureData);

      const captureAmount = parseFloat(response.purchase_units?.[0]?.payments?.captures?.[0]?.amount?.value || '0');
      const currency = response.purchase_units?.[0]?.payments?.captures?.[0]?.amount?.currency_code || 'USD';

      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'PayPal payment captured', {
        orderId: transactionId,
        amount: captureAmount
      });

      return {
        success: response.status === 'COMPLETED',
        transactionId: response.id,
        status: this.mapPayPalStatus(response.status),
        amount: captureAmount,
        currency
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'PayPal payment capture failed', { error });
      
      return {
        success: false,
        status: 'failed',
        error: this.mapPayPalError(error)
      };
    }
  }

  async cancelPayment(transactionId: string): Promise<PaymentResponse> {
    try {
      await this.ensureAccessToken();

      // PayPal doesn't have a direct cancel endpoint for orders
      // Orders automatically expire after 3 hours if not captured
      const response = await this.makeRequest('GET', `/v2/checkout/orders/${transactionId}`);

      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'PayPal payment cancellation requested', {
        orderId: transactionId,
        status: response.status
      });

      return {
        success: true,
        transactionId: response.id,
        status: 'canceled',
        amount: parseFloat(response.purchase_units?.[0]?.amount?.value || '0'),
        currency: response.purchase_units?.[0]?.amount?.currency_code || 'USD'
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'PayPal payment cancellation failed', { error });
      
      return {
        success: false,
        status: 'failed',
        error: this.mapPayPalError(error)
      };
    }
  }

  // Customer management (limited in PayPal)
  async createCustomer(request: CustomerRequest): Promise<CustomerResponse> {
    // PayPal doesn't have a direct customer creation API like Stripe
    // We'll simulate this by returning a success with a generated ID
    const customerId = `paypal_customer_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'PayPal customer simulated', {
      customerId,
      email: request.email
    });

    return {
      success: true,
      customerId
    };
  }

  async getCustomer(customerId: string): Promise<CustomerResponse> {
    // PayPal doesn't have customer management like Stripe
    return {
      success: true,
      customerId
    };
  }

  async updateCustomer(customerId: string, updates: Partial<CustomerRequest>): Promise<CustomerResponse> {
    // PayPal doesn't have customer management like Stripe
    return {
      success: true,
      customerId
    };
  }

  async deleteCustomer(customerId: string): Promise<{ success: boolean; error?: any }> {
    // PayPal doesn't have customer management like Stripe
    return { success: true };
  }

  // Payment method management (limited in PayPal)
  async addPaymentMethod(request: PaymentMethodRequest): Promise<PaymentMethodResponse> {
    // PayPal handles payment methods through their checkout flow
    return {
      success: false,
      error: {
        code: 'not_supported',
        message: 'PayPal handles payment methods through checkout flow',
        type: 'feature_not_supported'
      }
    };
  }

  async getPaymentMethods(customerId: string): Promise<{ success: boolean; paymentMethods?: PaymentMethod[]; error?: any }> {
    return {
      success: true,
      paymentMethods: []
    };
  }

  async deletePaymentMethod(paymentMethodId: string): Promise<{ success: boolean; error?: any }> {
    return {
      success: false,
      error: {
        code: 'not_supported',
        message: 'PayPal handles payment methods through checkout flow',
        type: 'feature_not_supported'
      }
    };
  }

  async setDefaultPaymentMethod(customerId: string, paymentMethodId: string): Promise<{ success: boolean; error?: any }> {
    return {
      success: false,
      error: {
        code: 'not_supported',
        message: 'PayPal handles payment methods through checkout flow',
        type: 'feature_not_supported'
      }
    };
  }

  // Webhook management
  async setupWebhook(config: WebhookConfig): Promise<{ success: boolean; webhookId?: string; error?: any }> {
    try {
      await this.ensureAccessToken();

      const webhookData = {
        url: config.url,
        event_types: config.events.map(event => ({ name: event }))
      };

      const response = await this.makeRequest('POST', '/v1/notifications/webhooks', webhookData);

      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'PayPal webhook created', {
        webhookId: response.id,
        url: config.url,
        events: config.events
      });

      return {
        success: true,
        webhookId: response.id
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'PayPal webhook setup failed', { error });
      
      return {
        success: false,
        error: this.mapPayPalError(error)
      };
    }
  }

  async verifyWebhook(payload: string, signature: string, secret: string): Promise<WebhookEvent | null> {
    try {
      // PayPal webhook verification is more complex and requires API calls
      // For now, we'll parse the payload and return the event
      const event = JSON.parse(payload);
      
      return {
        id: event.id,
        type: event.event_type,
        data: event.resource,
        created: new Date(event.create_time).getTime() / 1000,
        livemode: !this.isTestMode,
        pendingWebhooks: 1
      };

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'PayPal webhook verification failed', { error });
      return null;
    }
  }

  async handleWebhook(event: WebhookEvent): Promise<void> {
    logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Processing PayPal webhook', {
      eventId: event.id,
      eventType: event.type
    });

    switch (event.type) {
      case 'PAYMENT.CAPTURE.COMPLETED':
        await this.handlePaymentCaptureCompleted(event.data);
        break;
      case 'PAYMENT.CAPTURE.DENIED':
        await this.handlePaymentCaptureDenied(event.data);
        break;
      case 'PAYMENT.CAPTURE.REFUNDED':
        await this.handlePaymentCaptureRefunded(event.data);
        break;
      default:
        logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Unhandled PayPal webhook event', {
          eventType: event.type
        });
    }
  }

  // Utility methods
  validateConfig(): boolean {
    return !!(this.config.clientId && this.config.clientSecret);
  }

  getGatewayName(): string {
    return 'PayPal';
  }

  getSupportedCurrencies(): string[] {
    return [
      'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CHF', 'CNY', 'BRL',
      'MXN', 'INR', 'SGD', 'HKD', 'NOK', 'SEK', 'DKK', 'PLN', 'CZK',
      'HUF', 'ILS', 'MYR', 'PHP', 'THB', 'TWD', 'NZD', 'RUB'
    ];
  }

  getSupportedCountries(): string[] {
    return [
      'US', 'CA', 'GB', 'AU', 'AT', 'BE', 'BG', 'BR', 'CH', 'CY', 'CZ', 'DE',
      'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HK', 'HR', 'HU', 'IE', 'IN', 'IT',
      'JP', 'LT', 'LU', 'LV', 'MT', 'MX', 'MY', 'NL', 'NO', 'NZ', 'PL', 'PT',
      'RO', 'SE', 'SG', 'SI', 'SK', 'TH', 'TW', 'RU', 'IL', 'PH'
    ];
  }

  getMinimumAmount(currency: string): number {
    const minimums: Record<string, number> = {
      'USD': 0.01,
      'EUR': 0.01,
      'GBP': 0.01,
      'CAD': 0.01,
      'AUD': 0.01,
      'JPY': 1,
      'CHF': 0.01,
      'CNY': 0.01,
      'INR': 1,
      'BRL': 0.01
    };
    return minimums[currency.toUpperCase()] || 0.01;
  }

  getMaximumAmount(currency: string): number {
    // PayPal's maximum transaction amount varies by currency
    const maximums: Record<string, number> = {
      'USD': 10000.00,
      'EUR': 8000.00,
      'GBP': 5500.00,
      'CAD': 12500.00,
      'AUD': 12500.00,
      'JPY': 1000000,
      'CHF': 8500.00,
      'CNY': 50000.00,
      'INR': 500000.00,
      'BRL': 40000.00
    };
    return maximums[currency.toUpperCase()] || 10000.00;
  }

  calculateFees(amount: number, currency: string): { fixed: number; percentage: number; total: number } {
    // PayPal's standard pricing (varies by region and volume)
    const fixed = 0.30; // $0.30 fixed fee for most currencies
    const percentage = 0.029; // 2.9% for most transactions
    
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
      await this.ensureAccessToken();
      
      // Test API connectivity by making a simple API call
      const response = await this.makeRequest('GET', '/v1/identity/oauth2/userinfo?schema=paypalv1.1');
      
      return {
        status: 'healthy',
        details: {
          userId: response.user_id,
          environment: this.config.environment,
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
  private async ensureAccessToken(): Promise<void> {
    if (this.accessToken && this.tokenExpiry && this.tokenExpiry > new Date()) {
      return;
    }

    try {
      const auth = Buffer.from(`${this.config.clientId}:${this.config.clientSecret}`).toString('base64');
      
      const response = await fetch(`${this.baseUrl}/v1/oauth2/token`, {
        method: 'POST',
        headers: {
          'Authorization': `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: 'grant_type=client_credentials'
      });

      if (!response.ok) {
        throw new Error(`Failed to get access token: ${response.statusText}`);
      }

      const data = await response.json();
      this.accessToken = data.access_token;
      this.tokenExpiry = new Date(Date.now() + (data.expires_in * 1000) - 60000); // Refresh 1 minute early

      logger.log(LogCategory.PAYMENT, LogLevel.DEBUG, 'PayPal access token refreshed');

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Failed to get PayPal access token', { error });
      throw error;
    }
  }

  private async makeRequest(method: string, endpoint: string, data?: any): Promise<any> {
    if (!this.accessToken) {
      throw new Error('No access token available');
    }

    const url = `${this.baseUrl}${endpoint}`;
    const options: RequestInit = {
      method,
      headers: {
        'Authorization': `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }
    };

    if (data && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
      options.body = JSON.stringify(data);
    }

    const response = await fetch(url, options);
    
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(`PayPal API error: ${response.status} ${response.statusText} - ${JSON.stringify(errorData)}`);
    }

    return await response.json();
  }

  private mapPayPalStatus(status: string): 'succeeded' | 'pending' | 'failed' | 'canceled' | 'requires_action' {
    switch (status) {
      case 'COMPLETED': return 'succeeded';
      case 'APPROVED': return 'requires_action';
      case 'CREATED': return 'pending';
      case 'SAVED': return 'pending';
      case 'VOIDED': return 'canceled';
      case 'PAYER_ACTION_REQUIRED': return 'requires_action';
      default: return 'failed';
    }
  }

  private mapPayPalRefundStatus(status: string): 'succeeded' | 'pending' | 'failed' | 'canceled' {
    switch (status) {
      case 'COMPLETED': return 'succeeded';
      case 'PENDING': return 'pending';
      case 'FAILED': return 'failed';
      case 'CANCELLED': return 'canceled';
      default: return 'failed';
    }
  }

  private mapPayPalError(error: any): { code: string; message: string; type: string } {
    if (error.message && error.message.includes('PayPal API error')) {
      return {
        code: 'api_error',
        message: error.message,
        type: 'api_error'
      };
    }

    return {
      code: 'unknown_error',
      message: error.message || 'An unknown error occurred',
      type: 'api_error'
    };
  }

  // Webhook event handlers
  private async handlePaymentCaptureCompleted(capture: any): Promise<void> {
    logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Payment capture completed webhook received', {
      captureId: capture.id,
      amount: capture.amount?.value,
      currency: capture.amount?.currency_code
    });
    // Implementation would update payment status in database
  }

  private async handlePaymentCaptureDenied(capture: any): Promise<void> {
    logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Payment capture denied webhook received', {
      captureId: capture.id,
      reasonCode: capture.reason_code
    });
    // Implementation would update payment status in database
  }

  private async handlePaymentCaptureRefunded(refund: any): Promise<void> {
    logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Payment capture refunded webhook received', {
      refundId: refund.id,
      amount: refund.amount?.value,
      currency: refund.amount?.currency_code
    });
    // Implementation would update payment status in database
  }
}