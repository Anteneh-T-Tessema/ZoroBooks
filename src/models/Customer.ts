import { Entity, PrimaryKey, Property, ManyToOne, OneToMany, Collection, Unique, Index } from '@mikro-orm/core';
import { v4 } from 'uuid';
import { Organization } from './Organization';
import { Invoice } from './Invoice';
import { Payment } from './Payment';

export interface Address {
  street1: string;
  street2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

@Entity()
@Unique({ properties: ['organization', 'customerNumber'] })
@Unique({ properties: ['organization', 'email'] })
export class Customer {
  @PrimaryKey()
  id: string = v4();

  @ManyToOne(() => Organization)
  @Index()
  organization!: Organization;

  @Property()
  @Index()
  customerNumber!: string;

  @Property({ nullable: true })
  companyName?: string;

  @Property()
  contactName!: string;

  @Property()
  @Index()
  email!: string;

  @Property({ nullable: true })
  phone?: string;

  @Property({ type: 'json' })
  billingAddress!: Address;

  @Property({ type: 'json', nullable: true })
  shippingAddress?: Address;

  @Property({ default: 'Net 30' })
  paymentTerms: string = 'Net 30';

  @Property({ type: 'decimal', precision: 15, scale: 2, nullable: true })
  creditLimit?: number;

  @Property({ default: false })
  taxExempt: boolean = false;

  @Property({ nullable: true })
  taxId?: string;

  @Property({ default: 'USD' })
  currency: string = 'USD';

  @Property({ default: true })
  portalAccess: boolean = true;

  @Property({ nullable: true, hidden: true })
  portalPasswordHash?: string;

  @Property({ nullable: true })
  portalLastLogin?: Date;

  @Property({ nullable: true, hidden: true })
  mfaSecret?: string;

  @Property({ default: false })
  mfaEnabled: boolean = false;

  @Property({ nullable: true, hidden: true })
  passwordResetToken?: string;

  @Property({ nullable: true })
  passwordResetExpires?: Date;

  @Property({ nullable: true })
  emailVerificationToken?: string;

  @Property({ default: false })
  emailVerified: boolean = false;

  @Property({ default: 0 })
  loginAttempts: number = 0;

  @Property({ nullable: true })
  lockUntil?: Date;

  @OneToMany(() => Invoice, invoice => invoice.customer)
  invoices = new Collection<Invoice>(this);

  @OneToMany(() => Payment, payment => payment.customer)
  payments = new Collection<Payment>(this);

  @Property()
  createdAt: Date = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date = new Date();

  // AI Agent Methods
  async getPaymentHistory(): Promise<Payment[]> {
    return this.payments.getItems().filter(p => p.status === 'COMPLETED');
  }

  async getOutstandingBalance(): Promise<number> {
    const outstandingInvoices = this.invoices.getItems().filter(
      invoice => ['SENT', 'VIEWED', 'OVERDUE', 'PARTIALLY_PAID'].includes(invoice.status)
    );
    
    return outstandingInvoices.reduce((total, invoice) => {
      const paidAmount = invoice.payments.getItems()
        .filter(p => p.status === 'COMPLETED')
        .reduce((sum, p) => sum + p.amount, 0);
      return total + (invoice.total - paidAmount);
    }, 0);
  }

  async getAveragePaymentDays(): Promise<number> {
    const paidInvoices = this.invoices.getItems().filter(i => i.status === 'PAID');
    if (paidInvoices.length === 0) return 0;

    const totalDays = paidInvoices.reduce((sum, invoice) => {
      if (invoice.paidAt) {
        const daysDiff = Math.floor((invoice.paidAt.getTime() - invoice.dueDate.getTime()) / (1000 * 60 * 60 * 24));
        return sum + daysDiff;
      }
      return sum;
    }, 0);

    return totalDays / paidInvoices.length;
  }

  async getCreditRisk(): Promise<'LOW' | 'MEDIUM' | 'HIGH'> {
    const outstandingBalance = await this.getOutstandingBalance();
    const averagePaymentDays = await this.getAveragePaymentDays();
    
    if (this.creditLimit && outstandingBalance > this.creditLimit * 0.9) return 'HIGH';
    if (averagePaymentDays > 30) return 'HIGH';
    if (averagePaymentDays > 15) return 'MEDIUM';
    return 'LOW';
  }

  async getPaymentRecommendation(): Promise<string> {
    const risk = await this.getCreditRisk();
    const outstandingBalance = await this.getOutstandingBalance();
    
    if (risk === 'HIGH') {
      return `High risk customer with $${outstandingBalance.toFixed(2)} outstanding. Consider requiring payment before new orders.`;
    }
    if (risk === 'MEDIUM') {
      return `Medium risk customer. Monitor payment patterns and consider shorter payment terms.`;
    }
    return `Low risk customer with good payment history.`;
  }
}