import { Entity, PrimaryKey, Property, ManyToOne, OneToMany, Collection, Unique, Index, Enum } from '@mikro-orm/core';
import { v4 } from 'uuid';
import { Organization } from './Organization';
import { Customer } from './Customer';
import { InvoiceLineItem } from './InvoiceLineItem';
import { Payment } from './Payment';
import { InvoiceTemplate } from './InvoiceTemplate';

export enum InvoiceStatus {
  DRAFT = 'DRAFT',
  SENT = 'SENT',
  VIEWED = 'VIEWED',
  PAID = 'PAID',
  PARTIALLY_PAID = 'PARTIALLY_PAID',
  OVERDUE = 'OVERDUE',
  CANCELLED = 'CANCELLED'
}

@Entity()
@Unique({ properties: ['organization', 'invoiceNumber'] })
export class Invoice {
  @PrimaryKey()
  id: string = v4();

  @Property()
  @Index()
  invoiceNumber!: string;

  @ManyToOne(() => Customer)
  @Index()
  customer!: Customer;

  @ManyToOne(() => Organization)
  @Index()
  organization!: Organization;

  @ManyToOne(() => InvoiceTemplate, { nullable: true })
  template?: InvoiceTemplate;

  @Enum(() => InvoiceStatus)
  @Index()
  status: InvoiceStatus = InvoiceStatus.DRAFT;

  @Property({ type: 'date' })
  @Index()
  issueDate!: Date;

  @Property({ type: 'date' })
  @Index()
  dueDate!: Date;

  @Property({ type: 'decimal', precision: 15, scale: 2 })
  subtotal!: number;

  @Property({ type: 'decimal', precision: 15, scale: 2, default: 0 })
  taxAmount: number = 0;

  @Property({ type: 'decimal', precision: 15, scale: 2 })
  total!: number;

  @Property({ default: 'USD' })
  currency: string = 'USD';

  @Property({ type: 'decimal', precision: 10, scale: 6, nullable: true })
  exchangeRate?: number;

  @Property({ default: 'Net 30' })
  paymentTerms: string = 'Net 30';

  @Property({ type: 'text', nullable: true })
  notes?: string;

  @Property({ type: 'text', nullable: true })
  internalNotes?: string;

  @Property({ nullable: true })
  pdfUrl?: string;

  @Property({ nullable: true })
  sentAt?: Date;

  @Property({ nullable: true })
  viewedAt?: Date;

  @Property({ nullable: true })
  paidAt?: Date;

  @OneToMany(() => InvoiceLineItem, lineItem => lineItem.invoice, { cascade: ['persist', 'remove'] as any })
  lineItems = new Collection<InvoiceLineItem>(this);

  @OneToMany(() => Payment, payment => payment.invoice)
  payments = new Collection<Payment>(this);

  @Property()
  createdAt: Date = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date = new Date();

  // AI Agent Methods
  async calculateTotals(): Promise<void> {
    const items = this.lineItems.getItems();
    this.subtotal = items.reduce((sum, item) => sum + item.total, 0);
    this.taxAmount = items.reduce((sum, item) => sum + (item.total * item.taxRate), 0);
    this.total = this.subtotal + this.taxAmount;
  }

  async getPaidAmount(): Promise<number> {
    return this.payments.getItems()
      .filter(p => p.status === 'COMPLETED')
      .reduce((sum, p) => sum + p.amount, 0);
  }

  async getRemainingBalance(): Promise<number> {
    const paidAmount = await this.getPaidAmount();
    return this.total - paidAmount;
  }

  async updateStatus(): Promise<void> {
    if (this.status === InvoiceStatus.CANCELLED) return;

    const paidAmount = await this.getPaidAmount();
    const remainingBalance = this.total - paidAmount;

    if (remainingBalance <= 0.01) { // Account for floating point precision
      this.status = InvoiceStatus.PAID;
      this.paidAt = new Date();
    } else if (paidAmount > 0) {
      this.status = InvoiceStatus.PARTIALLY_PAID;
    } else if (this.dueDate < new Date() && this.status !== InvoiceStatus.DRAFT) {
      this.status = InvoiceStatus.OVERDUE;
    }
  }

  async getDaysOverdue(): Promise<number> {
    if (this.status !== InvoiceStatus.OVERDUE) return 0;
    const today = new Date();
    return Math.floor((today.getTime() - this.dueDate.getTime()) / (1000 * 60 * 60 * 24));
  }

  async getPaymentPrediction(): Promise<{ probability: number; estimatedDays: number; confidence: string }> {
    // AI-powered payment prediction based on customer history and invoice characteristics
    const customerHistory = await this.customer.getAveragePaymentDays();
    const customerRisk = await this.customer.getCreditRisk();
    const invoiceAge = Math.floor((new Date().getTime() - this.issueDate.getTime()) / (1000 * 60 * 60 * 24));
    
    let probability = 0.85; // Base probability
    let estimatedDays = customerHistory || 30;
    
    // Adjust based on customer risk
    if (customerRisk === 'HIGH') {
      probability *= 0.6;
      estimatedDays *= 1.5;
    } else if (customerRisk === 'MEDIUM') {
      probability *= 0.8;
      estimatedDays *= 1.2;
    }
    
    // Adjust based on invoice amount
    const avgInvoiceAmount = 1000; // This would come from historical data
    if (this.total > avgInvoiceAmount * 2) {
      probability *= 0.9;
      estimatedDays *= 1.1;
    }
    
    // Adjust based on invoice age
    if (invoiceAge > 30) {
      probability *= 0.7;
    }
    
    const confidence = probability > 0.8 ? 'HIGH' : probability > 0.6 ? 'MEDIUM' : 'LOW';
    
    return {
      probability: Math.min(probability, 1),
      estimatedDays: Math.round(estimatedDays),
      confidence
    };
  }

  async getCollectionRecommendation(): Promise<string> {
    const daysOverdue = await this.getDaysOverdue();
    const remainingBalance = await this.getRemainingBalance();
    const prediction = await this.getPaymentPrediction();
    
    if (daysOverdue > 60) {
      return `Invoice is ${daysOverdue} days overdue ($${remainingBalance.toFixed(2)}). Consider collection agency or legal action.`;
    } else if (daysOverdue > 30) {
      return `Invoice is ${daysOverdue} days overdue. Send final notice and consider stopping services.`;
    } else if (daysOverdue > 15) {
      return `Invoice is ${daysOverdue} days overdue. Send payment reminder and follow up by phone.`;
    } else if (prediction.confidence === 'LOW') {
      return `Payment prediction confidence is low. Monitor closely and consider proactive outreach.`;
    }
    
    return `Invoice is current. Expected payment in ${prediction.estimatedDays} days with ${(prediction.probability * 100).toFixed(0)}% confidence.`;
  }

  async generatePaymentLink(expiresInHours: number = 72): Promise<string> {
    // This would integrate with the PaymentLinkService
    const token = v4();
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + expiresInHours);
    
    // In a real implementation, this would create a PaymentLink entity
    return `https://pay.aria-finance.com/invoice/${this.id}/pay?token=${token}`;
  }

  async canBeCancelled(): Promise<boolean> {
    const paidAmount = await this.getPaidAmount();
    return paidAmount === 0 && this.status !== InvoiceStatus.CANCELLED;
  }

  async getAIInsights(): Promise<string[]> {
    const insights: string[] = [];
    
    const prediction = await this.getPaymentPrediction();
    const collectionRec = await this.getCollectionRecommendation();
    const daysOverdue = await this.getDaysOverdue();
    
    insights.push(collectionRec);
    
    if (prediction.confidence === 'LOW') {
      insights.push('Payment prediction has low confidence - consider customer outreach.');
    }
    
    if (this.total > 5000) {
      insights.push('High-value invoice - consider requiring partial payment upfront for future orders.');
    }
    
    if (daysOverdue === 0 && this.dueDate.getTime() - new Date().getTime() < 7 * 24 * 60 * 60 * 1000) {
      insights.push('Invoice due within 7 days - consider sending payment reminder.');
    }
    
    return insights;
  }
}