import { EntityManager } from '@mikro-orm/core';
import { Customer } from '../models/Customer';
import { Invoice } from '../models/Invoice';
import { Payment } from '../models/Payment';
import { Organization } from '../models/Organization';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export interface SavedPaymentMethod {
  id: string;
  customerId: string;
  type: PaymentMethodType;
  provider: PaymentProvider;
  token: string;
  lastFour: string;
  expiryMonth?: number;
  expiryYear?: number;
  brand?: string;
  holderName?: string;
  bankName?: string;
  accountType?: 'checking' | 'savings';
  isDefault: boolean;
  isActive: boolean;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaymentRequest {
  invoiceId: string;
  customerId: string;
  amount: number;
  currency: string;
  paymentMethodId?: string;
  savePaymentMethod?: boolean;
  paymentMethodData?: NewPaymentMethodData;
  billingAddress?: BillingAddress;
  metadata?: Record<string, any>;
}

export interface NewPaymentMethodData {
  type: PaymentMethodType;
  cardNumber?: string;
  expiryMonth?: number;
  expiryYear?: number;
  cvv?: string;
  holderName?: string;
  bankAccountNumber?: string;
  routingNumber?: string;
  accountType?: 'checking' | 'savings';
}

export interface BillingAddress {
  street1: string;
  street2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface PaymentResult {
  success: boolean;
  paymentId?: string;
  transactionId?: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  paymentMethod: string;
  receiptUrl?: string;
  confirmationNumber?: string;
  error?: string;
  requiresAction?: boolean;
  actionUrl?: string;
  metadata?: Record<string, any>;
}

export interface PaymentConfirmation {
  paymentId: string;
  invoiceId: string;
  invoiceNumber: string;
  amount: number;
  currency: string;
  paymentDate: Date;
  paymentMethod: string;
  transactionId: string;
  confirmationNumber: string;
  status: PaymentStatus;
  customer: {
    name: string;
    email: string;
  };
  organization: {
    name: string;
    email?: string;
    phone?: string;
  };
  receiptUrl: string;
  pdfReceiptUrl: string;
}

export interface PaymentReceipt {
  id: string;
  paymentId: string;
  invoiceId: string;
  receiptNumber: string;
  issueDate: Date;
  customer: {
    name: string;
    email: string;
    address: BillingAddress;
  };
  organization: {
    name: string;
    address: BillingAddress;
    email?: string;
    phone?: string;
    website?: string;
    logo?: string;
  };
  payment: {
    amount: number;
    currency: string;
    paymentDate: Date;
    paymentMethod: string;
    transactionId: string;
    confirmationNumber: string;
  };
  invoice: {
    invoiceNumber: string;
    originalAmount: number;
    amountPaid: number;
    remainingBalance: number;
  };
  pdfUrl: string;
}

export interface OneClickPaymentSetup {
  customerId: string;
  paymentMethodId: string;
  maxAmount?: number;
  expiresAt?: Date;
  requiresCvv: boolean;
  metadata?: Record<string, any>;
}

export interface PaymentMethodValidation {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  suggestions: string[];
}

export enum PaymentMethodType {
  CREDIT_CARD = 'credit_card',
  DEBIT_CARD = 'debit_card',
  BANK_ACCOUNT = 'bank_account',
  DIGITAL_WALLET = 'digital_wallet'
}

export enum PaymentProvider {
  STRIPE = 'stripe',
  PAYPAL = 'paypal',
  SQUARE = 'square',
  AUTHORIZE_NET = 'authorize_net'
}

export enum PaymentStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
  REFUNDED = 'refunded',
  PARTIALLY_REFUNDED = 'partially_refunded'
}

export class PortalPaymentService {
  constructor(private em: EntityManager) {}

  /**
   * Process payment for invoice
   */
  async processPayment(paymentRequest: PaymentRequest): Promise<PaymentResult> {
    try {
      // Validate payment request
      const validation = await this.validatePaymentRequest(paymentRequest);
      if (!validation.isValid) {
        return {
          success: false,
          status: PaymentStatus.FAILED,
          amount: paymentRequest.amount,
          currency: paymentRequest.currency,
          paymentMethod: 'unknown',
          error: validation.errors.join(', ')
        };
      }

      // Get invoice and customer
      const invoice = await this.em.findOne(Invoice, 
        { id: paymentRequest.invoiceId, customer: paymentRequest.customerId },
        { populate: ['customer', 'organization'] }
      );

      if (!invoice) {
        return {
          success: false,
          status: PaymentStatus.FAILED,
          amount: paymentRequest.amount,
          currency: paymentRequest.currency,
          paymentMethod: 'unknown',
          error: 'Invoice not found'
        };
      }

      // Get or create payment method
      let paymentMethod: SavedPaymentMethod | undefined;
      if (paymentRequest.paymentMethodId) {
        paymentMethod = await this.getPaymentMethod(paymentRequest.customerId, paymentRequest.paymentMethodId);
      } else if (paymentRequest.paymentMethodData) {
        // Create new payment method
        const newPaymentMethod = await this.createPaymentMethod(
          paymentRequest.customerId,
          paymentRequest.paymentMethodData,
          paymentRequest.savePaymentMethod || false
        );
        if (newPaymentMethod.success) {
          paymentMethod = newPaymentMethod.paymentMethod;
        }
      }

      if (!paymentMethod) {
        return {
          success: false,
          status: PaymentStatus.FAILED,
          amount: paymentRequest.amount,
          currency: paymentRequest.currency,
          paymentMethod: 'unknown',
          error: 'Payment method not available'
        };
      }

      // Process payment with provider
      const providerResult = await this.processPaymentWithProvider(
        paymentMethod,
        paymentRequest,
        invoice
      );

      if (!providerResult.success) {
        return providerResult;
      }

      // Create payment record
      const payment = new Payment();
      payment.id = this.generateId('pay');
      payment.customer = invoice.customer;
      payment.organization = invoice.organization;
      payment.invoice = invoice;
      payment.amount = paymentRequest.amount;
      payment.currency = paymentRequest.currency;
      payment.paymentMethod = this.getPaymentMethodDescription(paymentMethod);
      payment.status = providerResult.status;
      payment.transactionId = providerResult.transactionId;
      payment.paymentDate = new Date();
      payment.metadata = {
        ...paymentRequest.metadata,
        provider: paymentMethod.provider,
        paymentMethodId: paymentMethod.id
      };

      await this.em.persistAndFlush(payment);

      // Update invoice
      if (providerResult.status === PaymentStatus.COMPLETED) {
        invoice.amountPaid += paymentRequest.amount;
        if (invoice.amountPaid >= invoice.total) {
          invoice.status = 'paid';
        } else {
          invoice.status = 'partial';
        }
        await this.em.persistAndFlush(invoice);
      }

      // Generate receipt
      const receiptUrl = await this.generateReceipt(payment.id);

      const result: PaymentResult = {
        success: true,
        paymentId: payment.id,
        transactionId: providerResult.transactionId,
        status: providerResult.status,
        amount: paymentRequest.amount,
        currency: paymentRequest.currency,
        paymentMethod: this.getPaymentMethodDescription(paymentMethod),
        receiptUrl,
        confirmationNumber: this.generateConfirmationNumber(),
        metadata: providerResult.metadata
      };

      logger.log(LogLevel.INFO, LogCategory.API, 'Portal payment processed', undefined, undefined, {
        paymentId: payment.id,
        invoiceId: paymentRequest.invoiceId,
        amount: paymentRequest.amount,
        status: providerResult.status
      });

      return result;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Portal payment processing failed', undefined, error instanceof Error ? error : undefined);
      return {
        success: false,
        status: PaymentStatus.FAILED,
        amount: paymentRequest.amount,
        currency: paymentRequest.currency,
        paymentMethod: 'unknown',
        error: error instanceof Error ? error.message : 'Payment processing failed'
      };
    }
  }

  /**
   * Save payment method for customer
   */
  async savePaymentMethod(
    customerId: string,
    paymentMethodData: NewPaymentMethodData,
    setAsDefault: boolean = false
  ): Promise<{ success: boolean; paymentMethod?: SavedPaymentMethod; error?: string }> {
    try {
      const customer = await this.em.findOne(Customer, { id: customerId });
      if (!customer) {
        return { success: false, error: 'Customer not found' };
      }

      // Validate payment method data
      const validation = this.validatePaymentMethodData(paymentMethodData);
      if (!validation.isValid) {
        return { success: false, error: validation.errors.join(', ') };
      }

      // Tokenize payment method with provider
      const tokenResult = await this.tokenizePaymentMethod(paymentMethodData);
      if (!tokenResult.success) {
        return { success: false, error: tokenResult.error };
      }

      // If setting as default, unset other default methods
      if (setAsDefault) {
        await this.unsetDefaultPaymentMethods(customerId);
      }

      // Create saved payment method
      const paymentMethod: SavedPaymentMethod = {
        id: this.generateId('pm'),
        customerId,
        type: paymentMethodData.type,
        provider: tokenResult.provider!,
        token: tokenResult.token!,
        lastFour: this.getLastFour(paymentMethodData),
        expiryMonth: paymentMethodData.expiryMonth,
        expiryYear: paymentMethodData.expiryYear,
        brand: tokenResult.brand,
        holderName: paymentMethodData.holderName,
        bankName: tokenResult.bankName,
        accountType: paymentMethodData.accountType,
        isDefault: setAsDefault,
        isActive: true,
        metadata: tokenResult.metadata,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      // In production, save to database
      await this.savePaymentMethodToDatabase(paymentMethod);

      logger.log(LogLevel.INFO, LogCategory.API, 'Payment method saved', undefined, undefined, {
        customerId,
        paymentMethodId: paymentMethod.id,
        type: paymentMethod.type,
        isDefault: setAsDefault
      });

      return {
        success: true,
        paymentMethod
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to save payment method', undefined, error instanceof Error ? error : undefined);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to save payment method'
      };
    }
  }

  /**
   * Get customer's saved payment methods
   */
  async getPaymentMethods(customerId: string): Promise<SavedPaymentMethod[]> {
    try {
      // In production, query from database
      const paymentMethods: SavedPaymentMethod[] = [];

      // Mock data for demonstration
      if (customerId) {
        paymentMethods.push({
          id: 'pm_1',
          customerId,
          type: PaymentMethodType.CREDIT_CARD,
          provider: PaymentProvider.STRIPE,
          token: 'tok_visa_4242',
          lastFour: '4242',
          expiryMonth: 12,
          expiryYear: 2025,
          brand: 'Visa',
          holderName: 'John Doe',
          isDefault: true,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date()
        });
      }

      return paymentMethods.filter(pm => pm.isActive);

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to get payment methods', undefined, error instanceof Error ? error : undefined);
      return [];
    }
  }

  /**
   * Delete saved payment method
   */
  async deletePaymentMethod(
    customerId: string,
    paymentMethodId: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const paymentMethod = await this.getPaymentMethod(customerId, paymentMethodId);
      if (!paymentMethod) {
        return { success: false, error: 'Payment method not found' };
      }

      // Deactivate payment method
      paymentMethod.isActive = false;
      paymentMethod.updatedAt = new Date();

      // In production, update in database
      await this.updatePaymentMethodInDatabase(paymentMethod);

      // If this was the default method, set another as default
      if (paymentMethod.isDefault) {
        await this.setNewDefaultPaymentMethod(customerId, paymentMethodId);
      }

      logger.log(LogLevel.INFO, LogCategory.API, 'Payment method deleted', undefined, undefined, {
        customerId,
        paymentMethodId
      });

      return { success: true };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to delete payment method', undefined, error instanceof Error ? error : undefined);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to delete payment method'
      };
    }
  }

  /**
   * Process one-click payment
   */
  async processOneClickPayment(
    customerId: string,
    invoiceId: string,
    paymentMethodId?: string,
    cvv?: string
  ): Promise<PaymentResult> {
    try {
      // Get invoice
      const invoice = await this.em.findOne(Invoice, 
        { id: invoiceId, customer: customerId },
        { populate: ['customer', 'organization'] }
      );

      if (!invoice) {
        return {
          success: false,
          status: PaymentStatus.FAILED,
          amount: 0,
          currency: 'USD',
          paymentMethod: 'unknown',
          error: 'Invoice not found'
        };
      }

      // Get default payment method if not specified
      let paymentMethod: SavedPaymentMethod | undefined;
      if (paymentMethodId) {
        paymentMethod = await this.getPaymentMethod(customerId, paymentMethodId);
      } else {
        const paymentMethods = await this.getPaymentMethods(customerId);
        paymentMethod = paymentMethods.find(pm => pm.isDefault);
      }

      if (!paymentMethod) {
        return {
          success: false,
          status: PaymentStatus.FAILED,
          amount: invoice.total - invoice.amountPaid,
          currency: invoice.currency,
          paymentMethod: 'unknown',
          error: 'No payment method available'
        };
      }

      // Create payment request
      const paymentRequest: PaymentRequest = {
        invoiceId,
        customerId,
        amount: invoice.total - invoice.amountPaid,
        currency: invoice.currency,
        paymentMethodId: paymentMethod.id,
        metadata: {
          oneClickPayment: true,
          cvvProvided: !!cvv
        }
      };

      // Process payment
      return await this.processPayment(paymentRequest);

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'One-click payment failed', undefined, error instanceof Error ? error : undefined);
      return {
        success: false,
        status: PaymentStatus.FAILED,
        amount: 0,
        currency: 'USD',
        paymentMethod: 'unknown',
        error: error instanceof Error ? error.message : 'One-click payment failed'
      };
    }
  }

  /**
   * Get payment confirmation details
   */
  async getPaymentConfirmation(paymentId: string): Promise<PaymentConfirmation | null> {
    try {
      const payment = await this.em.findOne(Payment, { id: paymentId }, {
        populate: ['customer', 'organization', 'invoice']
      });

      if (!payment) {
        return null;
      }

      const confirmation: PaymentConfirmation = {
        paymentId: payment.id,
        invoiceId: payment.invoice?.id || '',
        invoiceNumber: payment.invoice?.invoiceNumber || '',
        amount: payment.amount,
        currency: payment.currency,
        paymentDate: payment.paymentDate,
        paymentMethod: payment.paymentMethod,
        transactionId: payment.transactionId || '',
        confirmationNumber: this.generateConfirmationNumber(),
        status: payment.status as PaymentStatus,
        customer: {
          name: payment.customer.name,
          email: payment.customer.email
        },
        organization: {
          name: payment.organization.name,
          email: payment.organization.email,
          phone: payment.organization.phone
        },
        receiptUrl: `/api/portal/payments/${payment.id}/receipt`,
        pdfReceiptUrl: `/api/portal/payments/${payment.id}/receipt.pdf`
      };

      return confirmation;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to get payment confirmation', undefined, error instanceof Error ? error : undefined);
      return null;
    }
  }

  /**
   * Generate payment receipt
   */
  async getPaymentReceipt(paymentId: string): Promise<PaymentReceipt | null> {
    try {
      const payment = await this.em.findOne(Payment, { id: paymentId }, {
        populate: ['customer', 'organization', 'invoice']
      });

      if (!payment) {
        return null;
      }

      const receipt: PaymentReceipt = {
        id: this.generateId('receipt'),
        paymentId: payment.id,
        invoiceId: payment.invoice?.id || '',
        receiptNumber: this.generateReceiptNumber(),
        issueDate: new Date(),
        customer: {
          name: payment.customer.name,
          email: payment.customer.email,
          address: {
            street1: payment.customer.billingAddress?.street1 || '',
            street2: payment.customer.billingAddress?.street2,
            city: payment.customer.billingAddress?.city || '',
            state: payment.customer.billingAddress?.state || '',
            postalCode: payment.customer.billingAddress?.postalCode || '',
            country: payment.customer.billingAddress?.country || 'US'
          }
        },
        organization: {
          name: payment.organization.name,
          address: {
            street1: payment.organization.address?.street1 || '',
            street2: payment.organization.address?.street2,
            city: payment.organization.address?.city || '',
            state: payment.organization.address?.state || '',
            postalCode: payment.organization.address?.postalCode || '',
            country: payment.organization.address?.country || 'US'
          },
          email: payment.organization.email,
          phone: payment.organization.phone,
          website: payment.organization.website,
          logo: payment.organization.logoUrl
        },
        payment: {
          amount: payment.amount,
          currency: payment.currency,
          paymentDate: payment.paymentDate,
          paymentMethod: payment.paymentMethod,
          transactionId: payment.transactionId || '',
          confirmationNumber: this.generateConfirmationNumber()
        },
        invoice: {
          invoiceNumber: payment.invoice?.invoiceNumber || '',
          originalAmount: payment.invoice?.total || 0,
          amountPaid: payment.invoice?.amountPaid || 0,
          remainingBalance: (payment.invoice?.total || 0) - (payment.invoice?.amountPaid || 0)
        },
        pdfUrl: `/api/portal/payments/${payment.id}/receipt.pdf`
      };

      return receipt;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to generate payment receipt', undefined, error instanceof Error ? error : undefined);
      return null;
    }
  }  //
 Private helper methods
  private async validatePaymentRequest(request: PaymentRequest): Promise<PaymentMethodValidation> {
    const errors: string[] = [];
    const warnings: string[] = [];
    const suggestions: string[] = [];

    // Validate amount
    if (request.amount <= 0) {
      errors.push('Payment amount must be greater than zero');
    }

    if (request.amount > 10000) {
      warnings.push('Large payment amount detected');
    }

    // Validate currency
    if (!['USD', 'EUR', 'GBP', 'CAD'].includes(request.currency)) {
      errors.push('Unsupported currency');
    }

    // Validate payment method
    if (!request.paymentMethodId && !request.paymentMethodData) {
      errors.push('Payment method is required');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      suggestions
    };
  }

  private validatePaymentMethodData(data: NewPaymentMethodData): PaymentMethodValidation {
    const errors: string[] = [];
    const warnings: string[] = [];
    const suggestions: string[] = [];

    if (data.type === PaymentMethodType.CREDIT_CARD || data.type === PaymentMethodType.DEBIT_CARD) {
      if (!data.cardNumber || data.cardNumber.length < 13) {
        errors.push('Valid card number is required');
      }

      if (!data.expiryMonth || data.expiryMonth < 1 || data.expiryMonth > 12) {
        errors.push('Valid expiry month is required');
      }

      if (!data.expiryYear || data.expiryYear < new Date().getFullYear()) {
        errors.push('Valid expiry year is required');
      }

      if (!data.cvv || data.cvv.length < 3) {
        errors.push('Valid CVV is required');
      }

      if (!data.holderName) {
        errors.push('Cardholder name is required');
      }
    }

    if (data.type === PaymentMethodType.BANK_ACCOUNT) {
      if (!data.bankAccountNumber) {
        errors.push('Bank account number is required');
      }

      if (!data.routingNumber) {
        errors.push('Routing number is required');
      }

      if (!data.accountType) {
        errors.push('Account type is required');
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      suggestions
    };
  }

  private async processPaymentWithProvider(
    paymentMethod: SavedPaymentMethod,
    request: PaymentRequest,
    invoice: Invoice
  ): Promise<PaymentResult> {
    try {
      // Mock payment processing - in production, integrate with actual payment providers
      const success = Math.random() > 0.1; // 90% success rate

      if (success) {
        return {
          success: true,
          transactionId: this.generateTransactionId(),
          status: PaymentStatus.COMPLETED,
          amount: request.amount,
          currency: request.currency,
          paymentMethod: this.getPaymentMethodDescription(paymentMethod),
          metadata: {
            provider: paymentMethod.provider,
            processingTime: Date.now()
          }
        };
      } else {
        return {
          success: false,
          status: PaymentStatus.FAILED,
          amount: request.amount,
          currency: request.currency,
          paymentMethod: this.getPaymentMethodDescription(paymentMethod),
          error: 'Payment declined by provider'
        };
      }

    } catch (error) {
      return {
        success: false,
        status: PaymentStatus.FAILED,
        amount: request.amount,
        currency: request.currency,
        paymentMethod: this.getPaymentMethodDescription(paymentMethod),
        error: error instanceof Error ? error.message : 'Provider error'
      };
    }
  }

  private async tokenizePaymentMethod(
    data: NewPaymentMethodData
  ): Promise<{ success: boolean; token?: string; provider?: PaymentProvider; brand?: string; bankName?: string; metadata?: Record<string, any>; error?: string }> {
    try {
      // Mock tokenization - in production, integrate with payment providers
      const token = `tok_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      
      let brand: string | undefined;
      let bankName: string | undefined;

      if (data.type === PaymentMethodType.CREDIT_CARD && data.cardNumber) {
        // Determine card brand from number
        if (data.cardNumber.startsWith('4')) brand = 'Visa';
        else if (data.cardNumber.startsWith('5')) brand = 'Mastercard';
        else if (data.cardNumber.startsWith('3')) brand = 'American Express';
        else brand = 'Unknown';
      }

      if (data.type === PaymentMethodType.BANK_ACCOUNT) {
        bankName = 'Mock Bank';
      }

      return {
        success: true,
        token,
        provider: PaymentProvider.STRIPE, // Default provider
        brand,
        bankName,
        metadata: {
          tokenizedAt: new Date().toISOString()
        }
      };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Tokenization failed'
      };
    }
  }

  private async createPaymentMethod(
    customerId: string,
    data: NewPaymentMethodData,
    save: boolean
  ): Promise<{ success: boolean; paymentMethod?: SavedPaymentMethod; error?: string }> {
    if (save) {
      return await this.savePaymentMethod(customerId, data, false);
    } else {
      // Create temporary payment method
      const tokenResult = await this.tokenizePaymentMethod(data);
      if (!tokenResult.success) {
        return { success: false, error: tokenResult.error };
      }

      const tempPaymentMethod: SavedPaymentMethod = {
        id: this.generateId('temp_pm'),
        customerId,
        type: data.type,
        provider: tokenResult.provider!,
        token: tokenResult.token!,
        lastFour: this.getLastFour(data),
        expiryMonth: data.expiryMonth,
        expiryYear: data.expiryYear,
        brand: tokenResult.brand,
        holderName: data.holderName,
        bankName: tokenResult.bankName,
        accountType: data.accountType,
        isDefault: false,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      return {
        success: true,
        paymentMethod: tempPaymentMethod
      };
    }
  }

  private async getPaymentMethod(customerId: string, paymentMethodId: string): Promise<SavedPaymentMethod | undefined> {
    // In production, query from database
    const paymentMethods = await this.getPaymentMethods(customerId);
    return paymentMethods.find(pm => pm.id === paymentMethodId);
  }

  private async unsetDefaultPaymentMethods(customerId: string): Promise<void> {
    // In production, update all payment methods to set isDefault = false
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Unsetting default payment methods', undefined, undefined, {
      customerId
    });
  }

  private async setNewDefaultPaymentMethod(customerId: string, excludeId: string): Promise<void> {
    // In production, find another active payment method and set as default
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Setting new default payment method', undefined, undefined, {
      customerId,
      excludeId
    });
  }

  private async savePaymentMethodToDatabase(paymentMethod: SavedPaymentMethod): Promise<void> {
    // In production, save to database
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Payment method saved to database', undefined, undefined, {
      paymentMethodId: paymentMethod.id,
      customerId: paymentMethod.customerId
    });
  }

  private async updatePaymentMethodInDatabase(paymentMethod: SavedPaymentMethod): Promise<void> {
    // In production, update in database
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Payment method updated in database', undefined, undefined, {
      paymentMethodId: paymentMethod.id
    });
  }

  private async generateReceipt(paymentId: string): Promise<string> {
    // In production, generate actual receipt
    return `/api/portal/payments/${paymentId}/receipt`;
  }

  private getPaymentMethodDescription(paymentMethod: SavedPaymentMethod): string {
    switch (paymentMethod.type) {
      case PaymentMethodType.CREDIT_CARD:
      case PaymentMethodType.DEBIT_CARD:
        return `${paymentMethod.brand || 'Card'} ending in ${paymentMethod.lastFour}`;
      case PaymentMethodType.BANK_ACCOUNT:
        return `${paymentMethod.bankName || 'Bank'} ${paymentMethod.accountType || 'account'} ending in ${paymentMethod.lastFour}`;
      case PaymentMethodType.DIGITAL_WALLET:
        return `Digital wallet ending in ${paymentMethod.lastFour}`;
      default:
        return 'Payment method';
    }
  }

  private getLastFour(data: NewPaymentMethodData): string {
    if (data.cardNumber) {
      return data.cardNumber.slice(-4);
    }
    if (data.bankAccountNumber) {
      return data.bankAccountNumber.slice(-4);
    }
    return '0000';
  }

  private generateId(prefix: string): string {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateTransactionId(): string {
    return `txn_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateConfirmationNumber(): string {
    return `CNF${Date.now().toString().slice(-6)}${Math.random().toString(36).substr(2, 4).toUpperCase()}`;
  }

  private generateReceiptNumber(): string {
    return `RCP${Date.now().toString().slice(-6)}${Math.random().toString(36).substr(2, 4).toUpperCase()}`;
  }
}