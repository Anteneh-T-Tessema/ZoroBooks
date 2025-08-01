import { Entity, PrimaryKey, Property, ManyToOne, Index, Enum } from '@mikro-orm/core';
import { v4 } from 'uuid';
import { Invoice } from './Invoice';
import { Customer } from './Customer';
import { Organization } from './Organization';
import { GeneralLedgerEntry } from './GeneralLedgerEntry';

export enum PaymentStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  REFUNDED = 'REFUNDED',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED'
}

export interface PaymentMethod {
  type: 'CREDIT_CARD' | 'ACH' | 'PAYPAL' | 'WIRE_TRANSFER' | 'CHECK';
  last4?: string;
  brand?: string;
  expiryMonth?: number;
  expiryYear?: number;
  bankName?: string;
  accountType?: string;
}

@Entity()
export class Payment {
  @PrimaryKey()
  id: string = v4();

  @ManyToOne(() => Invoice)
  @Index()
  invoice!: Invoice;

  @ManyToOne(() => Customer)
  @Index()
  customer!: Customer;

  @ManyToOne(() => Organization)
  @Index()
  organization!: Organization;

  @Property({ type: 'decimal', precision: 15, scale: 2 })
  amount!: number;

  @Property({ default: 'USD' })
  currency: string = 'USD';

  @Property({ type: 'json' })
  paymentMethod!: PaymentMethod;

  @Property()
  paymentProcessor!: string;

  @Property()
  @Index()
  processorTransactionId!: string;

  @Property({ type: 'decimal', precision: 15, scale: 2, default: 0 })
  processorFee: number = 0;

  @Property({ type: 'decimal', precision: 15, scale: 2 })
  netAmount!: number;

  @Enum(() => PaymentStatus)
  @Index()
  status: PaymentStatus = PaymentStatus.PENDING;

  @Property({ nullable: true })
  processedAt?: Date;

  @ManyToOne(() => GeneralLedgerEntry, { nullable: true })
  journalEntry?: GeneralLedgerEntry;

  @Property({ type: 'text', nullable: true })
  failureReason?: string;

  @Property({ type: 'json', nullable: true })
  metadata?: Record<string, any>;

  @Property()
  createdAt: Date = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date = new Date();

  // AI Agent Methods
  async getFraudRiskScore(): Promise<{
    score: number;
    risk: 'LOW' | 'MEDIUM' | 'HIGH';
    factors: string[];
  }> {
    const factors: string[] = [];
    let score = 0;

    // Check payment amount vs customer history
    const customerAvgPayment = 1000; // Would come from customer payment history
    if (this.amount > customerAvgPayment * 3) {
      score += 30;
      factors.push('Payment amount significantly higher than customer average');
    }

    // Check payment method
    if (this.paymentMethod.type === 'CREDIT_CARD') {
      // Check for new card
      const isNewCard = true; // Would check against customer's saved payment methods
      if (isNewCard) {
        score += 20;
        factors.push('New credit card used');
      }
    }

    // Check payment timing
    const invoiceAge = Math.floor((new Date().getTime() - this.invoice.issueDate.getTime()) / (1000 * 60 * 60 * 24));
    if (invoiceAge < 1) {
      score += 15;
      factors.push('Payment made very quickly after invoice creation');
    }

    // Check customer risk
    const customerRisk = await this.customer.getCreditRisk();
    if (customerRisk === 'HIGH') {
      score += 25;
      factors.push('Customer has high credit risk profile');
    }

    const risk = score > 50 ? 'HIGH' : score > 25 ? 'MEDIUM' : 'LOW';

    return { score, risk, factors };
  }

  async getProcessingRecommendation(): Promise<string> {
    const fraudRisk = await this.getFraudRiskScore();
    
    if (fraudRisk.risk === 'HIGH') {
      return `High fraud risk (${fraudRisk.score}%). Consider manual review before processing. Risk factors: ${fraudRisk.factors.join(', ')}`;
    } else if (fraudRisk.risk === 'MEDIUM') {
      return `Medium fraud risk (${fraudRisk.score}%). Monitor transaction closely. Risk factors: ${fraudRisk.factors.join(', ')}`;
    }
    
    return 'Low fraud risk. Safe to process automatically.';
  }

  calculateNetAmount(): void {
    this.netAmount = this.amount - this.processorFee;
  }

  async canBeRefunded(): Promise<boolean> {
    return this.status === PaymentStatus.COMPLETED && 
           !!this.processedAt && 
           (new Date().getTime() - this.processedAt.getTime()) < (180 * 24 * 60 * 60 * 1000); // 180 days
  }

  async getRefundableAmount(): Promise<number> {
    if (!await this.canBeRefunded()) return 0;
    
    // Check for existing refunds
    const refundedAmount = 0; // Would query for existing refunds
    return this.amount - refundedAmount;
  }

  // AI-powered payment success prediction
  async getPredictedSuccessRate(): Promise<{
    probability: number;
    confidence: 'LOW' | 'MEDIUM' | 'HIGH';
    factors: string[];
  }> {
    const factors: string[] = [];
    let probability = 0.85; // Base success rate

    // Customer payment history
    const customerHistory = await this.customer.getPaymentHistory();
    const successRate = customerHistory.length > 0 
      ? customerHistory.filter(p => p.status === PaymentStatus.COMPLETED).length / customerHistory.length
      : 0.85;
    
    probability = (probability + successRate) / 2;
    factors.push(`Customer success rate: ${(successRate * 100).toFixed(1)}%`);

    // Payment method reliability
    if (this.paymentMethod.type === 'ACH') {
      probability *= 0.95;
      factors.push('ACH payments have high success rate');
    } else if (this.paymentMethod.type === 'CREDIT_CARD') {
      probability *= 0.90;
      factors.push('Credit card payments have good success rate');
    }

    // Payment amount
    if (this.amount > 10000) {
      probability *= 0.85;
      factors.push('Large payment amounts have slightly lower success rates');
    }

    const confidence = probability > 0.9 ? 'HIGH' : probability > 0.7 ? 'MEDIUM' : 'LOW';

    return {
      probability: Math.min(probability, 1),
      confidence,
      factors
    };
  }

  // AI-powered retry strategy
  async getRetryRecommendation(): Promise<{
    shouldRetry: boolean;
    delayMinutes: number;
    maxRetries: number;
    reasoning: string;
  }> {
    if (this.status !== PaymentStatus.FAILED) {
      return {
        shouldRetry: false,
        delayMinutes: 0,
        maxRetries: 0,
        reasoning: 'Payment has not failed'
      };
    }

    const retryCount = this.metadata?.retryCount || 0;
    let shouldRetry = true;
    let delayMinutes = Math.pow(2, retryCount) * 15; // Exponential backoff
    let maxRetries = 3;

    // Analyze failure reason
    if (this.failureReason?.includes('insufficient_funds')) {
      delayMinutes = 24 * 60; // Wait 24 hours for insufficient funds
      maxRetries = 2;
    } else if (this.failureReason?.includes('card_declined')) {
      shouldRetry = false;
      maxRetries = 0;
    } else if (this.failureReason?.includes('network_error')) {
      delayMinutes = 5; // Quick retry for network errors
      maxRetries = 5;
    }

    if (retryCount >= maxRetries) {
      shouldRetry = false;
    }

    return {
      shouldRetry,
      delayMinutes,
      maxRetries,
      reasoning: `Based on failure reason "${this.failureReason}" and ${retryCount} previous attempts`
    };
  }

  validate(): string[] {
    const errors: string[] = [];

    if (this.amount <= 0) {
      errors.push('Payment amount must be greater than zero');
    }

    if (this.processorFee < 0) {
      errors.push('Processor fee cannot be negative');
    }

    if (this.netAmount < 0) {
      errors.push('Net amount cannot be negative');
    }

    if (!this.paymentMethod.type) {
      errors.push('Payment method type is required');
    }

    if (!this.paymentProcessor) {
      errors.push('Payment processor is required');
    }

    if (!this.processorTransactionId) {
      errors.push('Processor transaction ID is required');
    }

    return errors;
  }
}