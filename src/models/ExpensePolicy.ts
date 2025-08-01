import { Entity, PrimaryKey, Property, ManyToOne, Index, Enum } from '@mikro-orm/core';
import { Organization } from './Organization';
import { User } from './User';

export enum PolicyType {
  AMOUNT_LIMIT = 'AMOUNT_LIMIT',
  CATEGORY_RESTRICTION = 'CATEGORY_RESTRICTION',
  RECEIPT_REQUIREMENT = 'RECEIPT_REQUIREMENT',
  APPROVAL_THRESHOLD = 'APPROVAL_THRESHOLD',
  CUSTOM = 'CUSTOM'
}

export enum PolicySeverity {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH'
}

@Entity()
@Index({ properties: ['organizationId', 'isActive'] })
@Index({ properties: ['organizationId', 'policyType'] })
export class ExpensePolicy {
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

  @Enum(() => PolicyType)
  @Index()
  policyType!: PolicyType;

  @Property({ type: 'json' })
  conditions!: Array<{
    field: string;
    operator: 'EQUALS' | 'GREATER_THAN' | 'LESS_THAN' | 'CONTAINS' | 'IN' | 'NOT_IN';
    value: any;
    logicalOperator?: 'AND' | 'OR';
  }>;

  @Property({ type: 'json' })
  actions!: Array<{
    type: 'BLOCK' | 'WARN' | 'REQUIRE_APPROVAL' | 'REQUIRE_RECEIPT' | 'REQUIRE_FIELD' | 'FLAG_FOR_REVIEW';
    message: string;
    value?: any;
    approverRole?: string;
    field?: string;
  }>;

  @Enum(() => PolicySeverity)
  severity: PolicySeverity = PolicySeverity.MEDIUM;

  @Property({ default: true })
  autoEnforce: boolean = true;

  @Property({ type: 'json', nullable: true })
  notificationSettings?: {
    notifyEmployee: boolean;
    notifyManager: boolean;
    notifyAdmin: boolean;
    emailTemplate?: string;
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
  evaluatePolicy(expenseData: any): {
    violated: boolean;
    violations: Array<{
      condition: any;
      action: any;
      message: string;
    }>;
  } {
    const violations = [];
    let violated = false;

    for (const condition of this.conditions) {
      const fieldValue = this.getFieldValue(expenseData, condition.field);
      const conditionMet = this.evaluateCondition(fieldValue, condition.operator, condition.value);

      if (conditionMet) {
        violated = true;
        for (const action of this.actions) {
          violations.push({
            condition,
            action,
            message: action.message
          });
        }
      }
    }

    return { violated, violations };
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

  shouldBlock(): boolean {
    return this.actions.some(action => action.type === 'BLOCK');
  }

  shouldWarn(): boolean {
    return this.actions.some(action => action.type === 'WARN');
  }

  requiresApproval(): boolean {
    return this.actions.some(action => action.type === 'REQUIRE_APPROVAL');
  }

  requiresReceipt(): boolean {
    return this.actions.some(action => action.type === 'REQUIRE_RECEIPT');
  }

  getRequiredFields(): string[] {
    return this.actions
      .filter(action => action.type === 'REQUIRE_FIELD')
      .map(action => action.field!)
      .filter(field => field);
  }

  getApproverRoles(): string[] {
    return this.actions
      .filter(action => action.type === 'REQUIRE_APPROVAL' && action.approverRole)
      .map(action => action.approverRole!)
      .filter(role => role);
  }
}