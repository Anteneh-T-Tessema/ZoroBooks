export interface PaymentMethod {
  id: string;
  type: 'card' | 'bank_account' | 'digital_wallet';
  last4?: string;
  brand?: string;
  expiryMonth?: number;
  expiryYear?: number;
  holderName?: string;
  isDefault: boolean;
  metadata?: Record<string, any>;
}

export interface PaymentRequest {
  amount: number;
  currency: string;
  paymentMethodId?: string;
  customerId?: string;
  description?: string;
  metadata?: Record<string, any>;
  captureMethod?: 'automatic' | 'manual';
  confirmationMethod?: 'automatic' | 'manual';
  returnUrl?: string;
  statementDescriptor?: string;
}

export interface PaymentResponse {
  success: boolean;
  transactionId?: string;
  status: 'succeeded' | 'pending' | 'failed' | 'canceled' | 'requires_action';
  amount?: number;
  currency?: string;
  fees?: number;
  netAmount?: number;
  clientSecret?: string;
  nextAction?: {
    type: string;
    redirectUrl?: string;
    useStripeSdk?: boolean;
  };
  error?: {
    code: string;
    message: string;
    type: string;
  };
  metadata?: Record<string, any>;
}

export interface RefundRequest {
  transactionId: string;
  amount?: number;
  reason?: 'duplicate' | 'fraudulent' | 'requested_by_customer';
  metadata?: Record<string, any>;
}

export interface RefundResponse {
  success: boolean;
  refundId?: string;
  amount?: number;
  currency?: string;
  status: 'succeeded' | 'pending' | 'failed' | 'canceled';
  error?: {
    code: string;
    message: string;
    type: string;
  };
}

export interface WebhookEvent {
  id: string;
  type: string;
  data: any;
  created: number;
  livemode: boolean;
  pendingWebhooks: number;
  request?: {
    id: string;
    idempotencyKey?: string;
  };
}

export interface WebhookConfig {
  url: string;
  events: string[];
  secret?: string;
}

export interface CustomerRequest {
  email: string;
  name?: string;
  phone?: string;
  description?: string;
  metadata?: Record<string, any>;
}

export interface CustomerResponse {
  success: boolean;
  customerId?: string;
  error?: {
    code: string;
    message: string;
    type: string;
  };
}

export interface PaymentMethodRequest {
  customerId: string;
  type: 'card' | 'bank_account';
  card?: {
    number: string;
    expMonth: number;
    expYear: number;
    cvc: string;
    holderName?: string;
  };
  bankAccount?: {
    accountNumber: string;
    routingNumber: string;
    accountType: 'checking' | 'savings';
    holderName: string;
  };
  setAsDefault?: boolean;
}

export interface PaymentMethodResponse {
  success: boolean;
  paymentMethod?: PaymentMethod;
  error?: {
    code: string;
    message: string;
    type: string;
  };
}

export abstract class PaymentGateway {
  protected config: any;
  protected isTestMode: boolean;

  constructor(config: any, isTestMode: boolean = false) {
    this.config = config;
    this.isTestMode = isTestMode;
  }

  // Core payment operations
  abstract processPayment(request: PaymentRequest): Promise<PaymentResponse>;
  abstract refundPayment(request: RefundRequest): Promise<RefundResponse>;
  abstract getPaymentStatus(transactionId: string): Promise<PaymentResponse>;
  abstract capturePayment(transactionId: string, amount?: number): Promise<PaymentResponse>;
  abstract cancelPayment(transactionId: string): Promise<PaymentResponse>;

  // Customer management
  abstract createCustomer(request: CustomerRequest): Promise<CustomerResponse>;
  abstract getCustomer(customerId: string): Promise<CustomerResponse>;
  abstract updateCustomer(customerId: string, updates: Partial<CustomerRequest>): Promise<CustomerResponse>;
  abstract deleteCustomer(customerId: string): Promise<{ success: boolean; error?: any }>;

  // Payment method management
  abstract addPaymentMethod(request: PaymentMethodRequest): Promise<PaymentMethodResponse>;
  abstract getPaymentMethods(customerId: string): Promise<{ success: boolean; paymentMethods?: PaymentMethod[]; error?: any }>;
  abstract deletePaymentMethod(paymentMethodId: string): Promise<{ success: boolean; error?: any }>;
  abstract setDefaultPaymentMethod(customerId: string, paymentMethodId: string): Promise<{ success: boolean; error?: any }>;

  // Webhook management
  abstract setupWebhook(config: WebhookConfig): Promise<{ success: boolean; webhookId?: string; error?: any }>;
  abstract verifyWebhook(payload: string, signature: string, secret: string): Promise<WebhookEvent | null>;
  abstract handleWebhook(event: WebhookEvent): Promise<void>;

  // Utility methods
  abstract validateConfig(): boolean;
  abstract getGatewayName(): string;
  abstract getSupportedCurrencies(): string[];
  abstract getSupportedCountries(): string[];
  abstract getMinimumAmount(currency: string): number;
  abstract getMaximumAmount(currency: string): number;
  abstract calculateFees(amount: number, currency: string): { fixed: number; percentage: number; total: number };

  // Health check
  abstract healthCheck(): Promise<{ status: 'healthy' | 'unhealthy'; details: any }>;
}