import { Entity, PrimaryKey, Property, ManyToOne, OneToMany, Collection, Index, Enum } from '@mikro-orm/core';
import { Organization } from './Organization';
import { User } from './User';

export enum WorkflowTrigger {
  AMOUNT_THRESHOLD = 'AMOUNT_THRESHOLD',
  CATEGORY = 'CATEGORY',
  EMPLOYEE_LEVEL = 'EMPLOYEE_LEVEL',
  POLICY_VIOLATION = 'POLICY_VIOLATION',
  CUSTOM_RULE = 'CUSTOM_RULE'
}

export enum WorkflowStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  DRAFT = 'DRAFT'
}

@Entity()
@Index({ properties: ['organizationId', 'isActive'] })
@Index({ properties: ['organizationId', 'priority'] })
export class ApprovalWorkflow {
  @PrimaryKey()
  id!: string;

  @Property()
  @Index()
  organizationId!: string;

  @ManyToOne(() => Organization)
  organization!: Organization;

  @Property()
  name!: string;

  @Property({ nullable: true })
  description?: string;

  @Property({ default: true })
  @Index()
  isActive: boolean = true;

  @Enum(() => WorkflowStatus)
  status: WorkflowStatus = WorkflowStatus.ACTIVE;

  @Property({ default: 1 })
  @Index()
  priority: number = 1; // Higher number = higher priority

  @Property({ type: 'json' })
  triggerConditions!: Array<{
    type: WorkflowTrigger;
    operator: 'EQUALS' | 'GREATER_THAN' | 'LESS_THAN' | 'CONTAINS' | 'IN' | 'NOT_IN';
    field: string;
    value: any;
    logicalOperator?: 'AND' | 'OR';
  }>;

  @OneToMany(() => ApprovalWorkflowStep, step => step.workflow, { orderBy: { stepNumber: 'ASC' } })
  steps = new Collection<ApprovalWorkflowStep>(this);

  @Property({ type: 'json', nullable: true })
  escalationRules?: {
    enabled: boolean;
    timeoutHours: number;
    escalateToRole?: string;
    escalateToUserId?: string;
    notificationTemplate?: string;
  };

  @Property({ type: 'json', nullable: true })
  notificationSettings?: {
    sendToSubmitter: boolean;
    sendToApprovers: boolean;
    sendToManagers: boolean;
    emailTemplate?: string;
    smsEnabled?: boolean;
    pushNotificationEnabled?: boolean;
  };

  @Property({ type: 'json', default: '{}' })
  customFields: Record<string, any> = {};

  @Property()
  @Index()
  createdBy!: string;

  @ManyToOne(() => User)
  creator!: User;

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
  isApplicable(expenseData: any): boolean {
    return this.triggerConditions.every(condition => {
      const fieldValue = this.getFieldValue(expenseData, condition.field);
      return this.evaluateCondition(fieldValue, condition.operator, condition.value);
    });
  }

  private getFieldValue(data: any, fieldPath: string): any {
    return fieldPath.split('.').reduce((obj, key) => obj?.[key], data);
  }

  private evaluateCondition(fieldValue: any, operator: string, conditionValue: any): boolean {
    switch (operator) {
      case 'EQUALS':
        return fieldValue === conditionValue;
      case 'GREATER_THAN':
        return Number(fieldValue) > Number(conditionValue);
      case 'LESS_THAN':
        return Number(fieldValue) < Number(conditionValue);
      case 'CONTAINS':
        return String(fieldValue).toLowerCase().includes(String(conditionValue).toLowerCase());
      case 'IN':
        return Array.isArray(conditionValue) && conditionValue.includes(fieldValue);
      case 'NOT_IN':
        return Array.isArray(conditionValue) && !conditionValue.includes(fieldValue);
      default:
        return false;
    }
  }

  getStepCount(): number {
    return this.steps.length;
  }

  hasEscalation(): boolean {
    return this.escalationRules?.enabled === true;
  }
}

@Entity()
@Index({ properties: ['workflowId', 'stepNumber'] })
@Index({ properties: ['approverId'] })
export class ApprovalWorkflowStep {
  @PrimaryKey()
  id!: string;

  @Property()
  @Index()
  workflowId!: string;

  @ManyToOne(() => ApprovalWorkflow)
  workflow!: ApprovalWorkflow;

  @Property()
  @Index()
  stepNumber!: number;

  @Property()
  stepName!: string;

  @Property({ nullable: true })
  description?: string;

  @Property()
  @Index()
  approverId!: string;

  @ManyToOne(() => User)
  approver!: User;

  @Property()
  approverName!: string;

  @Property()
  approverEmail!: string;

  @Property({ nullable: true })
  approverRole?: string;

  @Property({ default: false })
  isOptional: boolean = false;

  @Property({ default: false })
  allowDelegation: boolean = false;

  @Property({ default: false })
  allowParallelApproval: boolean = false;

  @Property({ nullable: true })
  timeoutHours?: number;

  @Property({ type: 'json', nullable: true })
  approvalCriteria?: {
    maxAmount?: number;
    requiredDocuments?: string[];
    policyChecks?: string[];
    customValidations?: Array<{
      name: string;
      rule: string;
      errorMessage: string;
    }>;
  };

  @Property({ type: 'json', nullable: true })
  autoApprovalRules?: {
    enabled: boolean;
    conditions: Array<{
      field: string;
      operator: string;
      value: any;
    }>;
  };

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
  canAutoApprove(expenseData: any): boolean {
    if (!this.autoApprovalRules?.enabled) return false;
    
    return this.autoApprovalRules.conditions.every(condition => {
      const fieldValue = this.getFieldValue(expenseData, condition.field);
      return this.evaluateCondition(fieldValue, condition.operator, condition.value);
    });
  }

  private getFieldValue(data: any, fieldPath: string): any {
    return fieldPath.split('.').reduce((obj, key) => obj?.[key], data);
  }

  private evaluateCondition(fieldValue: any, operator: string, conditionValue: any): boolean {
    switch (operator) {
      case 'EQUALS':
        return fieldValue === conditionValue;
      case 'GREATER_THAN':
        return Number(fieldValue) > Number(conditionValue);
      case 'LESS_THAN':
        return Number(fieldValue) < Number(conditionValue);
      default:
        return false;
    }
  }

  hasTimeout(): boolean {
    return this.timeoutHours !== null && this.timeoutHours !== undefined;
  }

  getTimeoutDate(startDate: Date): Date | null {
    if (!this.hasTimeout()) return null;
    const timeout = new Date(startDate);
    timeout.setHours(timeout.getHours() + this.timeoutHours!);
    return timeout;
  }
}