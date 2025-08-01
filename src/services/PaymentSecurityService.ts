import { EntityManager } from '@mikro-orm/core';
import { Payment } from '../models/Payment';
import { Invoice } from '../models/Invoice';
import { Customer } from '../models/Customer';
import crypto from 'crypto';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export interface SecurePaymentLink {
  id: string;
  url: string;
  token: string;
  expiresAt: Date;
  paymentId?: string;
  invoiceId?: string;
  customerId: string;
  amount: number;
  currency: string;
  isUsed: boolean;
  metadata?: Record<string, any>;
}

export interface PaymentTokenizationRequest {
  paymentMethodData: {
    type: 'card' | 'bank_account';
    cardNumber?: string;
    expiryMonth?: number;
    expiryYear?: number;
    cvv?: string;
    holderName?: string;
    accountNumber?: string;
    routingNumber?: string;
    accountType?: 'checking' | 'savings';
  };
  customerId: string;
}

export interface TokenizedPaymentMethod {
  token: string;
  type: 'card' | 'bank_account';
  last4: string;
  brand?: string;
  expiryMonth?: number;
  expiryYear?: number;
  holderName?: string;
  isDefault: boolean;
  createdAt: Date;
}

export interface FraudDetectionResult {
  riskScore: number; // 0-100, higher is riskier
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  flags: string[];
  recommendations: string[];
  shouldBlock: boolean;
  requiresManualReview: boolean;
}

export interface FraudDetectionRequest {
  amount: number;
  currency: string;
  customerId: string;
  paymentMethodToken?: string;
  ipAddress?: string;
  userAgent?: string;
  billingAddress?: {
    street: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  };
  metadata?: Record<string, any>;
}

export class PaymentSecurityService {
  private encryptionKey: string;
  private paymentLinks: Map<string, SecurePaymentLink> = new Map();
  private tokenizedMethods: Map<string, TokenizedPaymentMethod> = new Map();

  constructor(private em: EntityManager) {
    this.encryptionKey = process.env.PAYMENT_ENCRYPTION_KEY || this.generateEncryptionKey();
    
    if (!process.env.PAYMENT_ENCRYPTION_KEY) {
      logger.log(LogLevel.WARN, LogCategory.SECURITY, 'Using generated encryption key. Set PAYMENT_ENCRYPTION_KEY in production.');
    }
  }

  /**
   * Generate secure payment link
   */
  async generateSecurePaymentLink(
    customerId: string,
    amount: number,
    currency: string,
    invoiceId?: string,
    expirationMinutes: number = 60,
    metadata?: Record<string, any>
  ): Promise<SecurePaymentLink> {
    try {
      // Validate customer exists
      const customer = await this.em.findOne(Customer, { id: customerId });
      if (!customer) {
        throw new Error('Customer not found');
      }

      // Validate invoice if provided
      let invoice: Invoice | null = null;
      if (invoiceId) {
        invoice = await this.em.findOne(Invoice, { id: invoiceId });
        if (!invoice) {
          throw new Error('Invoice not found');
        }
      }

      // Generate secure token
      const linkId = crypto.randomUUID();
      const token = this.generateSecureToken();
      const expiresAt = new Date(Date.now() + expirationMinutes * 60 * 1000);

      const paymentLink: SecurePaymentLink = {
        id: linkId,
        url: `${process.env.BASE_URL}/payment/secure/${linkId}?token=${token}`,
        token,
        expiresAt,
        invoiceId,
        customerId,
        amount,
        currency,
        isUsed: false,
        metadata
      };

      // Store the payment link (in production, this would be in database)
      this.paymentLinks.set(linkId, paymentLink);

      // Log security event
      logger.log(LogLevel.INFO, LogCategory.SECURITY, 'Secure payment link generated', undefined, undefined, {
        linkId,
        customerId,
        amount,
        currency,
        expiresAt: expiresAt.toISOString()
      });

      return paymentLink;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.SECURITY, 'Failed to generate secure payment link', undefined, error instanceof Error ? error : undefined, {
        customerId,
        amount,
        currency
      });
      throw error;
    }
  }

  /**
   * Validate secure payment link
   */
  async validateSecurePaymentLink(linkId: string, token: string): Promise<{
    isValid: boolean;
    paymentLink?: SecurePaymentLink;
    error?: string;
  }> {
    try {
      const paymentLink = this.paymentLinks.get(linkId);

      if (!paymentLink) {
        return {
          isValid: false,
          error: 'Payment link not found'
        };
      }

      if (paymentLink.token !== token) {
        logger.log(LogLevel.WARN, LogCategory.SECURITY, 'Invalid payment link token attempted', undefined, undefined, {
          linkId,
          providedToken: token.substring(0, 8) + '...'
        });
        return {
          isValid: false,
          error: 'Invalid token'
        };
      }

      if (paymentLink.expiresAt < new Date()) {
        return {
          isValid: false,
          error: 'Payment link has expired'
        };
      }

      if (paymentLink.isUsed) {
        return {
          isValid: false,
          error: 'Payment link has already been used'
        };
      }

      return {
        isValid: true,
        paymentLink
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.SECURITY, 'Error validating payment link', undefined, error instanceof Error ? error : undefined, {
        linkId
      });
      return {
        isValid: false,
        error: 'Validation error'
      };
    }
  }

  /**
   * Mark payment link as used
   */
  async markPaymentLinkAsUsed(linkId: string): Promise<void> {
    const paymentLink = this.paymentLinks.get(linkId);
    if (paymentLink) {
      paymentLink.isUsed = true;
      this.paymentLinks.set(linkId, paymentLink);

      logger.log(LogLevel.INFO, LogCategory.SECURITY, 'Payment link marked as used', undefined, undefined, {
        linkId
      });
    }
  }

  /**
   * Tokenize payment method (PCI DSS compliant)
   */
  async tokenizePaymentMethod(request: PaymentTokenizationRequest): Promise<{
    success: boolean;
    token?: string;
    tokenizedMethod?: TokenizedPaymentMethod;
    error?: string;
  }> {
    try {
      // Validate customer
      const customer = await this.em.findOne(Customer, { id: request.customerId });
      if (!customer) {
        return {
          success: false,
          error: 'Customer not found'
        };
      }

      // Generate secure token
      const token = this.generatePaymentMethodToken();

      // Extract safe data for storage (never store full card numbers)
      let last4: string;
      let brand: string | undefined;

      if (request.paymentMethodData.type === 'card' && request.paymentMethodData.cardNumber) {
        last4 = request.paymentMethodData.cardNumber.slice(-4);
        brand = this.detectCardBrand(request.paymentMethodData.cardNumber);
        
        // Validate card number (basic Luhn algorithm check)
        if (!this.validateCardNumber(request.paymentMethodData.cardNumber)) {
          return {
            success: false,
            error: 'Invalid card number'
          };
        }
      } else if (request.paymentMethodData.type === 'bank_account' && request.paymentMethodData.accountNumber) {
        last4 = request.paymentMethodData.accountNumber.slice(-4);
      } else {
        return {
          success: false,
          error: 'Invalid payment method data'
        };
      }

      // Create tokenized payment method (in production, sensitive data would be encrypted and stored securely)
      const tokenizedMethod: TokenizedPaymentMethod = {
        token,
        type: request.paymentMethodData.type,
        last4,
        brand,
        expiryMonth: request.paymentMethodData.expiryMonth,
        expiryYear: request.paymentMethodData.expiryYear,
        holderName: request.paymentMethodData.holderName,
        isDefault: false,
        createdAt: new Date()
      };

      // Store tokenized method (in production, this would be in secure database)
      this.tokenizedMethods.set(token, tokenizedMethod);

      logger.log(LogLevel.INFO, LogCategory.SECURITY, 'Payment method tokenized', undefined, undefined, {
        token: token.substring(0, 8) + '...',
        customerId: request.customerId,
        type: request.paymentMethodData.type,
        last4
      });

      return {
        success: true,
        token,
        tokenizedMethod
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.SECURITY, 'Payment method tokenization failed', undefined, error instanceof Error ? error : undefined, {
        customerId: request.customerId
      });

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Tokenization failed'
      };
    }
  }

  /**
   * Get tokenized payment method
   */
  async getTokenizedPaymentMethod(token: string): Promise<TokenizedPaymentMethod | null> {
    return this.tokenizedMethods.get(token) || null;
  }

  /**
   * Fraud detection and prevention
   */
  async detectFraud(request: FraudDetectionRequest): Promise<FraudDetectionResult> {
    try {
      let riskScore = 0;
      const flags: string[] = [];
      const recommendations: string[] = [];

      // Amount-based risk assessment
      if (request.amount > 10000) {
        riskScore += 30;
        flags.push('high_amount');
        recommendations.push('Verify customer identity for high-value transactions');
      } else if (request.amount > 1000) {
        riskScore += 10;
        flags.push('medium_amount');
      }

      // Customer history analysis
      const customer = await this.em.findOne(Customer, { id: request.customerId }, {
        populate: ['payments']
      });

      if (customer) {
        const recentPayments = await this.em.find(Payment, {
          customer: customer.id,
          createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } // Last 24 hours
        });

        // Multiple payments in short time
        if (recentPayments.length > 5) {
          riskScore += 25;
          flags.push('multiple_recent_payments');
          recommendations.push('Review customer payment pattern');
        }

        // New customer with high amount
        const customerAge = Date.now() - customer.createdAt.getTime();
        if (customerAge < 7 * 24 * 60 * 60 * 1000 && request.amount > 500) { // Less than 7 days old
          riskScore += 20;
          flags.push('new_customer_high_amount');
          recommendations.push('Additional verification for new customers');
        }
      } else {
        riskScore += 40;
        flags.push('customer_not_found');
        recommendations.push('Verify customer exists');
      }

      // IP-based risk assessment (basic implementation)
      if (request.ipAddress) {
        // Check for known risky IP patterns (this would be more sophisticated in production)
        if (this.isRiskyIP(request.ipAddress)) {
          riskScore += 35;
          flags.push('risky_ip');
          recommendations.push('Verify customer location');
        }
      }

      // Currency mismatch risk
      if (customer && customer.organization.currency !== request.currency) {
        riskScore += 15;
        flags.push('currency_mismatch');
        recommendations.push('Verify currency selection');
      }

      // Determine risk level
      let riskLevel: 'low' | 'medium' | 'high' | 'critical';
      if (riskScore >= 80) {
        riskLevel = 'critical';
      } else if (riskScore >= 60) {
        riskLevel = 'high';
      } else if (riskScore >= 30) {
        riskLevel = 'medium';
      } else {
        riskLevel = 'low';
      }

      const shouldBlock = riskScore >= 80;
      const requiresManualReview = riskScore >= 60;

      const result: FraudDetectionResult = {
        riskScore,
        riskLevel,
        flags,
        recommendations,
        shouldBlock,
        requiresManualReview
      };

      logger.log(LogLevel.INFO, LogCategory.SECURITY, 'Fraud detection completed', undefined, undefined, {
        customerId: request.customerId,
        riskScore,
        riskLevel,
        flags: flags.length,
        shouldBlock,
        requiresManualReview
      });

      return result;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.SECURITY, 'Fraud detection failed', undefined, error instanceof Error ? error : undefined, {
        customerId: request.customerId
      });

      // Return high risk on error to be safe
      return {
        riskScore: 100,
        riskLevel: 'critical',
        flags: ['detection_error'],
        recommendations: ['Manual review required due to detection error'],
        shouldBlock: true,
        requiresManualReview: true
      };
    }
  }

  /**
   * Encrypt sensitive data
   */
  encryptSensitiveData(data: string): string {
    const cipher = crypto.createCipher('aes-256-cbc', this.encryptionKey);
    let encrypted = cipher.update(data, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return encrypted;
  }

  /**
   * Decrypt sensitive data
   */
  decryptSensitiveData(encryptedData: string): string {
    const decipher = crypto.createDecipher('aes-256-cbc', this.encryptionKey);
    let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }

  /**
   * Generate audit log for compliance
   */
  async generateComplianceAuditLog(
    action: string,
    userId: string,
    paymentId?: string,
    details?: Record<string, any>
  ): Promise<void> {
    const auditEntry = {
      timestamp: new Date().toISOString(),
      action,
      userId,
      paymentId,
      details,
      ipAddress: details?.ipAddress,
      userAgent: details?.userAgent
    };

    logger.log(LogLevel.INFO, LogCategory.AUDIT, `Payment compliance audit: ${action}`, undefined, undefined, auditEntry);

    // In production, this would also be stored in a separate audit database
  }

  // Private helper methods
  private generateEncryptionKey(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  private generateSecureToken(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  private generatePaymentMethodToken(): string {
    return 'pm_' + crypto.randomBytes(24).toString('hex');
  }

  private detectCardBrand(cardNumber: string): string {
    const number = cardNumber.replace(/\s/g, '');
    
    if (/^4/.test(number)) return 'visa';
    if (/^5[1-5]/.test(number)) return 'mastercard';
    if (/^3[47]/.test(number)) return 'amex';
    if (/^6(?:011|5)/.test(number)) return 'discover';
    
    return 'unknown';
  }

  private validateCardNumber(cardNumber: string): boolean {
    const number = cardNumber.replace(/\s/g, '');
    
    // Basic length check
    if (number.length < 13 || number.length > 19) {
      return false;
    }

    // Luhn algorithm
    let sum = 0;
    let isEven = false;

    for (let i = number.length - 1; i >= 0; i--) {
      let digit = parseInt(number.charAt(i), 10);

      if (isEven) {
        digit *= 2;
        if (digit > 9) {
          digit -= 9;
        }
      }

      sum += digit;
      isEven = !isEven;
    }

    return sum % 10 === 0;
  }

  private isRiskyIP(ipAddress: string): boolean {
    // Basic implementation - in production, this would check against threat intelligence databases
    const riskyPatterns = [
      /^10\./, // Private networks (might be suspicious for public payments)
      /^192\.168\./, // Private networks
      /^172\.16\./ // Private networks
    ];

    return riskyPatterns.some(pattern => pattern.test(ipAddress));
  }
}