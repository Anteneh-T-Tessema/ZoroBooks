import { Entity, PrimaryKey, Property, ManyToOne, OneToMany, Collection, Index, Enum } from '@mikro-orm/core';
import { Organization } from './Organization';
import { User } from './User';
import { Expense } from './Expense';

export enum ReportStatus {
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  PAID = 'PAID',
  CLOSED = 'CLOSED'
}

export enum ReportType {
  EXPENSE_REPORT = 'EXPENSE_REPORT',
  MILEAGE_REPORT = 'MILEAGE_REPORT',
  TRAVEL_REPORT = 'TRAVEL_REPORT',
  MIXED_REPORT = 'MIXED_REPORT'
}

@Entity()
@Index({ properties: ['organizationId', 'employeeId'] })
@Index({ properties: ['organizationId', 'status'] })
@Index({ properties: ['organizationId', 'submittedDate'] })
@Index({ properties: ['organizationId', 'reportPeriodStart'] })
export class ExpenseReport {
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
  reportName!: string;

  @Property({ nullable: true })
  description?: string;

  @Enum(() => ReportType)
  type!: ReportType;

  @Enum(() => ReportStatus)
  @Index()
  status: ReportStatus = ReportStatus.DRAFT;

  @Property({ type: 'date' })
  @Index()
  reportPeriodStart!: Date;

  @Property({ type: 'date' })
  @Index()
  reportPeriodEnd!: Date;

  @OneToMany(() => Expense, expense => expense.reportId, { nullable: true })
  expenses = new Collection<Expense>(this);

  @Property({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  totalAmount: number = 0;

  @Property({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  totalReimbursableAmount: number = 0;

  @Property({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  totalNonReimbursableAmount: number = 0;

  @Property({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  totalMileageAmount: number = 0;

  @Property({ default: 0 })
  expenseCount: number = 0;

  @Property({ type: 'json', default: '{}' })
  categoryBreakdown: Record<string, {
    count: number;
    amount: number;
    reimbursableAmount: number;
  }> = {};

  @Property({ type: 'json', default: '[]' })
  policyViolations: Array<{
    expenseId: string;
    violationType: string;
    description: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH';
  }> = [];

  @Property({ nullable: true })
  @Index()
  submittedDate?: Date;

  @Property({ nullable: true })
  approvedDate?: Date;

  @Property({ nullable: true })
  approvedBy?: string;

  @ManyToOne(() => User, { nullable: true })
  approver?: User;

  @Property({ nullable: true })
  rejectedDate?: Date;

  @Property({ nullable: true })
  rejectedBy?: string;

  @ManyToOne(() => User, { nullable: true })
  rejector?: User;

  @Property({ type: 'text', nullable: true })
  rejectionReason?: string;

  @Property({ nullable: true })
  paidDate?: Date;

  @Property({ nullable: true })
  paymentReference?: string;

  @Property({ nullable: true })
  reimbursementId?: string;

  @Property({ type: 'json', nullable: true })
  approvalWorkflow?: {
    workflowId: string;
    currentStep: number;
    steps: Array<{
      stepNumber: number;
      approverId: string;
      approverName: string;
      status: 'PENDING' | 'APPROVED' | 'REJECTED';
      processedAt?: Date;
      comments?: string;
    }>;
  };

  @Property({ type: 'json', default: '[]' })
  attachments: Array<{
    id: string;
    fileName: string;
    filePath: string;
    fileSize: number;
    mimeType: string;
    uploadedAt: Date;
    uploadedBy: string;
  }> = [];

  @Property({ type: 'json', default: '{}' })
  customFields: Record<string, any> = {};

  @Property({ type: 'text', nullable: true })
  notes?: string;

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
  canBeSubmitted(): boolean {
    return this.status === ReportStatus.DRAFT && this.expenseCount > 0;
  }

  canBeApproved(): boolean {
    return this.status === ReportStatus.SUBMITTED;
  }

  canBeRejected(): boolean {
    return this.status === ReportStatus.SUBMITTED;
  }

  canBeModified(): boolean {
    return [ReportStatus.DRAFT, ReportStatus.REJECTED].includes(this.status);
  }

  hasViolations(): boolean {
    return this.policyViolations.length > 0;
  }

  getHighSeverityViolations(): Array<any> {
    return this.policyViolations.filter(v => v.severity === 'HIGH');
  }

  isOverdue(): boolean {
    // Implement business logic for overdue reports
    if (!this.submittedDate) return false;
    const daysSinceSubmission = Math.floor(
      (new Date().getTime() - this.submittedDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    return daysSinceSubmission > 30; // Example: 30 days
  }

  getProcessingTime(): number | null {
    if (!this.submittedDate || !this.approvedDate) return null;
    return this.approvedDate.getTime() - this.submittedDate.getTime();
  }

  calculateTotals(): void {
    // This would be called when expenses are added/removed
    // Implementation would sum up all associated expenses
    this.totalAmount = this.expenses.getItems().reduce((sum, expense) => sum + expense.baseAmount, 0);
    this.totalReimbursableAmount = this.expenses.getItems()
      .filter(expense => !expense.isPersonal)
      .reduce((sum, expense) => sum + expense.baseAmount, 0);
    this.totalNonReimbursableAmount = this.totalAmount - this.totalReimbursableAmount;
    this.expenseCount = this.expenses.length;
  }

  updateCategoryBreakdown(): void {
    const breakdown: Record<string, any> = {};
    
    this.expenses.getItems().forEach(expense => {
      const categoryId = expense.categoryId;
      if (!breakdown[categoryId]) {
        breakdown[categoryId] = {
          count: 0,
          amount: 0,
          reimbursableAmount: 0
        };
      }
      
      breakdown[categoryId].count++;
      breakdown[categoryId].amount += expense.baseAmount;
      if (!expense.isPersonal) {
        breakdown[categoryId].reimbursableAmount += expense.baseAmount;
      }
    });
    
    this.categoryBreakdown = breakdown;
  }
}