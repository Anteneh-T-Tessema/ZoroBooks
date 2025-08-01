import { Entity, PrimaryKey, Property, ManyToOne, OneToMany, Collection, Index, Enum } from '@mikro-orm/core';
import { Organization } from './Organization';
import { User } from './User';
import { ExpenseCategory } from './ExpenseCategory';
import { Receipt } from './Receipt';
import { ExpenseApproval } from './ExpenseApproval';

export enum ExpenseStatus {
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  PAID = 'PAID',
  REIMBURSED = 'REIMBURSED'
}

export enum PaymentMethod {
  CASH = 'CASH',
  CREDIT_CARD = 'CREDIT_CARD',
  DEBIT_CARD = 'DEBIT_CARD',
  BANK_TRANSFER = 'BANK_TRANSFER',
  OTHER = 'OTHER'
}

@Entity()
@Index({ properties: ['organizationId', 'employeeId'] })
@Index({ properties: ['organizationId', 'status'] })
@Index({ properties: ['organizationId', 'expenseDate'] })
@Index({ properties: ['organizationId', 'categoryId'] })
@Index({ properties: ['organizationId', 'submittedDate'] })
export class Expense {
  @PrimaryKey()
  id!: string;

  @Property()
  @Index()
  organizationId!: string;

  @ManyToOne(() => Organization)
  organization!: Organization;

  @Property()
  @Index()
  employeeId!: string;

  @ManyToOne(() => User)
  employee!: User;

  @Property()
  @Index()
  categoryId!: string;

  @ManyToOne(() => ExpenseCategory)
  category!: ExpenseCategory;

  @Property({ nullable: true })
  subcategoryId?: string;

  @ManyToOne(() => ExpenseCategory, { nullable: true })
  subcategory?: ExpenseCategory;

  @Property({ type: 'decimal', precision: 10, scale: 2 })
  amount!: number;

  @Property({ length: 3 })
  currency!: string;

  @Property({ type: 'decimal', precision: 10, scale: 6, nullable: true })
  exchangeRate?: number;

  @Property({ type: 'decimal', precision: 10, scale: 2 })
  @Index()
  baseAmount!: number; // Amount in organization's base currency

  @Property()
  description!: string;

  @Property()
  businessPurpose!: string;

  @Property({ type: 'date' })
  @Index()
  expenseDate!: Date;

  @Property({ type: 'datetime', nullable: true })
  @Index()
  submittedDate?: Date;

  @Enum(() => ExpenseStatus)
  @Index()
  status: ExpenseStatus = ExpenseStatus.DRAFT;

  @Property({ nullable: true })
  approvalWorkflowId?: string;

  @Property({ nullable: true })
  currentApprovalStep?: number;

  @OneToMany(() => Receipt, receipt => receipt.expense)
  receipts = new Collection<Receipt>(this);

  @Property({ type: 'json', default: '[]' })
  attachmentIds: string[] = [];

  @Property({ nullable: true })
  @Index()
  merchantName?: string;

  @Property({ nullable: true })
  merchantCategory?: string;

  @Property({ type: 'json', nullable: true })
  location?: {
    address: string;
    city: string;
    state: string;
    country: string;
    coordinates?: {
      latitude: number;
      longitude: number;
    };
  };

  @Enum(() => PaymentMethod)
  paymentMethod!: PaymentMethod;

  @Property({ nullable: true })
  cardLast4?: string;

  @Property({ default: false })
  @Index()
  isPersonal: boolean = false;

  @Property({ default: false })
  @Index()
  isBillable: boolean = false;

  @Property({ nullable: true })
  @Index()
  clientId?: string;

  @Property({ nullable: true })
  @Index()
  projectId?: string;

  @Property({ type: 'json', default: '[]' })
  tags: string[] = [];

  @Property({ type: 'json', default: '{}' })
  customFields: Record<string, any> = {};

  @Property({ type: 'json', default: '[]' })
  policyViolations: Array<{
    id: string;
    policyId: string;
    policyName: string;
    violationType: 'AMOUNT_EXCEEDED' | 'MISSING_RECEIPT' | 'INVALID_CATEGORY' | 'DUPLICATE_EXPENSE' | 'POLICY_RULE_VIOLATION';
    description: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH';
    autoResolvable: boolean;
    resolvedAt?: Date;
    resolvedBy?: string;
  }> = [];

  @OneToMany(() => ExpenseApproval, approval => approval.expense)
  approvalHistory = new Collection<ExpenseApproval>(this);

  @Property({ nullable: true })
  reimbursementId?: string;

  @Property({ nullable: true })
  journalEntryId?: string;

  // Mileage-specific fields
  @Property({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  mileageDistance?: number;

  @Property({ type: 'decimal', precision: 10, scale: 4, nullable: true })
  mileageRate?: number;

  @Property({ nullable: true })
  vehicleId?: string;

  @Property({ type: 'json', nullable: true })
  tripDetails?: {
    startLocation: string;
    endLocation: string;
    startTime?: Date;
    endTime?: Date;
    purpose: string;
  };

  // AI/ML fields
  @Property({ type: 'decimal', precision: 3, scale: 2, nullable: true })
  aiCategoryConfidence?: number;

  @Property({ nullable: true })
  aiSuggestedCategoryId?: string;

  @Property({ type: 'json', nullable: true })
  aiExtractedData?: {
    ocrConfidence: number;
    extractedFields: Record<string, any>;
    processingTime: number;
  };

  @Property()
  createdAt: Date = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date = new Date();

  constructor() {
    this.id = this.generateId();
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }

  // Helper methods
  canBeUpdated(): boolean {
    return [ExpenseStatus.DRAFT, ExpenseStatus.REJECTED].includes(this.status);
  }

  canBeDeleted(): boolean {
    return this.status === ExpenseStatus.DRAFT;
  }

  canBeSubmitted(): boolean {
    return this.status === ExpenseStatus.DRAFT;
  }

  hasViolations(): boolean {
    return this.policyViolations.length > 0;
  }

  getUnresolvedViolations(): Array<any> {
    return this.policyViolations.filter(v => !v.resolvedAt);
  }

  getHighSeverityViolations(): Array<any> {
    return this.policyViolations.filter(v => v.severity === 'HIGH' && !v.resolvedAt);
  }
}