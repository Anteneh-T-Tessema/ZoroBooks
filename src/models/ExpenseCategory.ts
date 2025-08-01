import { Entity, PrimaryKey, Property, ManyToOne, OneToMany, Collection, Index } from '@mikro-orm/core';
import { Organization } from './Organization';

@Entity()
@Index({ properties: ['organizationId', 'name'] })
@Index({ properties: ['organizationId', 'isActive'] })
export class ExpenseCategory {
  @PrimaryKey()
  id!: string;

  @Property()
  @Index()
  name!: string;

  @Property({ nullable: true })
  description?: string;

  @Property({ nullable: true })
  @Index()
  parentCategoryId?: string;

  @ManyToOne(() => ExpenseCategory, { nullable: true })
  parentCategory?: ExpenseCategory;

  @OneToMany(() => ExpenseCategory, category => category.parentCategory)
  subcategories = new Collection<ExpenseCategory>(this);

  @Property()
  @Index()
  organizationId!: string;

  @ManyToOne(() => Organization)
  organization!: Organization;

  @Property({ default: true })
  @Index()
  isActive: boolean = true;

  @Property({ default: true })
  allowSubcategories: boolean = true;

  @Property({ default: false })
  requiresReceipt: boolean = false;

  @Property({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  maxAmount?: number;

  @Property({ nullable: true })
  glAccountCode?: string;

  @Property({ default: false })
  taxDeductible: boolean = false;

  @Property({ type: 'json', nullable: true })
  customFields?: Record<string, any>;

  @Property({ type: 'json', nullable: true })
  policyRules?: Array<{
    id: string;
    name: string;
    type: 'AMOUNT_LIMIT' | 'RECEIPT_REQUIRED' | 'APPROVAL_REQUIRED' | 'CUSTOM';
    condition: string;
    action: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH';
  }>;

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
}