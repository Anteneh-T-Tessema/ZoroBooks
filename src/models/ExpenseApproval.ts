import { Entity, PrimaryKey, Property, ManyToOne, Index, Enum } from '@mikro-orm/core';
import { Organization } from './Organization';
import { User } from './User';
import { Expense } from './Expense';

export enum ApprovalStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  DELEGATED = 'DELEGATED',
  ESCALATED = 'ESCALATED',
  EXPIRED = 'EXPIRED'
}

export enum ApprovalAction {
  APPROVE = 'APPROVE',
  REJECT = 'REJECT',
  DELEGATE = 'DELEGATE',
  REQUEST_INFO = 'REQUEST_INFO',
  ESCALATE = 'ESCALATE'
}

@Entity()
@Index({ properties: ['organizationId', 'expenseId'] })
@Index({ properties: ['organizationId', 'approverId'] })
@Index({ properties: ['organizationId', 'status'] })
@Index({ properties: ['organizationId', 'stepNumber'] })
@Index({ properties: ['organizationId', 'dueDate'] })
export class ExpenseApproval {
  @PrimaryKey()
  id!: string;

  @Property()
  @Index()
  organizationId!: string;

  @ManyToOne(() => Organization)
  organization!: Organization;

  @Property()
  @Index()
  expenseId!: string;

  @ManyToOne(() => Expense)
  expense!: Expense;

  @Property()
  @Index()
  workflowInstanceId!: string;

  @Property()
  @Index()
  stepNumber!: number;

  @Property()
  stepName!: string;

  @Property()
  @Index()
  approverId!: string;

  @ManyToOne(() => User)
  approver!: User;

  @Property()
  approverName!: string;

  @Property()
  approverEmail!: string;

  @Enum(() => ApprovalStatus)
  @Index()
  status: ApprovalStatus = ApprovalStatus.PENDING;

  @Property({ type: 'text', nullable: true })
  comments?: string;

  @Property({ nullable: true })
  processedAt?: Date;

  @Property({ nullable: true })
  @Index()
  delegatedTo?: string;

  @ManyToOne(() => User, { nullable: true })
  delegatedToUser?: User;

  @Property({ nullable: true })
  delegatedAt?: Date;

  @Property({ type: 'text', nullable: true })
  delegationReason?: string;

  @Property({ nullable: true })
  escalatedTo?: string;

  @ManyToOne(() => User, { nullable: true })
  escalatedToUser?: User;

  @Property({ nullable: true })
  escalatedAt?: Date;

  @Property({ type: 'text', nullable: true })
  escalationReason?: string;

  @Property({ nullable: true })
  @Index()
  dueDate?: Date;

  @Property({ nullable: true })
  reminderSentAt?: Date;

  @Property({ default: 0 })
  reminderCount: number = 0;

  @Enum(() => ApprovalAction, { nullable: true })
  lastAction?: ApprovalAction;

  @Property({ type: 'json', nullable: true })
  approvalCriteria?: {
    maxAmount?: number;
    requiredFields?: string[];
    policyChecks?: string[];
    customRules?: Array<{
      name: string;
      condition: string;
      action: string;
    }>;
  };

  @Property({ type: 'json', nullable: true })
  metadata?: {
    ipAddress?: string;
    userAgent?: string;
    location?: string;
    deviceInfo?: string;
    sessionId?: string;
  };

  @Property({ type: 'json', default: '[]' })
  attachments: Array<{
    id: string;
    fileName: string;
    filePath: string;
    fileSize: number;
    mimeType: string;
    uploadedAt: Date;
  }> = [];

  @Property({ type: 'json', default: '{}' })
  customFields: Record<string, any> = {};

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
  isPending(): boolean {
    return this.status === ApprovalStatus.PENDING;
  }

  isProcessed(): boolean {
    return [
      ApprovalStatus.APPROVED,
      ApprovalStatus.REJECTED,
      ApprovalStatus.DELEGATED,
      ApprovalStatus.ESCALATED,
      ApprovalStatus.EXPIRED
    ].includes(this.status);
  }

  isOverdue(): boolean {
    return this.dueDate ? new Date() > this.dueDate && this.isPending() : false;
  }

  getDaysOverdue(): number {
    if (!this.isOverdue()) return 0;
    const now = new Date();
    const diffTime = now.getTime() - this.dueDate!.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  }

  canBeProcessed(): boolean {
    return this.status === ApprovalStatus.PENDING;
  }

  canBeDelegated(): boolean {
    return this.status === ApprovalStatus.PENDING;
  }

  canBeEscalated(): boolean {
    return this.status === ApprovalStatus.PENDING && this.isOverdue();
  }

  getProcessingTime(): number | null {
    if (!this.processedAt) return null;
    return this.processedAt.getTime() - this.createdAt.getTime();
  }
}