import { Entity, PrimaryKey, Property, ManyToOne, Index } from '@mikro-orm/core';
import { Organization } from './Organization';

@Entity()
@Index({ properties: ['organizationId', 'isActive'] })
@Index({ properties: ['organizationId', 'effectiveDate'] })
@Index({ properties: ['organizationId', 'isDefault'] })
export class MileageRate {
  @PrimaryKey()
  id!: string;

  @Property()
  @Index()
  organizationId!: string;

  @ManyToOne(() => Organization)
  organization!: Organization;

  @Property()
  name!: string;

  @Property({ type: 'decimal', precision: 10, scale: 4 })
  ratePerMile!: number;

  @Property({ length: 3 })
  currency!: string;

  @Property({ nullable: true })
  vehicleType?: string;

  @Property({ type: 'date' })
  @Index()
  effectiveDate!: Date;

  @Property({ type: 'date', nullable: true })
  endDate?: Date;

  @Property({ default: true })
  @Index()
  isActive: boolean = true;

  @Property({ default: false })
  @Index()
  isDefault: boolean = false;

  @Property({ nullable: true })
  description?: string;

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
  isEffective(date: Date = new Date()): boolean {
    const effectiveCheck = date >= this.effectiveDate;
    const endCheck = !this.endDate || date <= this.endDate;
    return this.isActive && effectiveCheck && endCheck;
  }

  calculateMileageExpense(miles: number): number {
    return miles * this.ratePerMile;
  }

  isExpired(): boolean {
    return this.endDate ? new Date() > this.endDate : false;
  }

  getDaysUntilExpiry(): number | null {
    if (!this.endDate) return null;
    const now = new Date();
    const diffTime = this.endDate.getTime() - now.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  }

  isApplicableForVehicle(vehicleType?: string): boolean {
    if (!this.vehicleType) return true; // Universal rate
    if (!vehicleType) return false;
    return this.vehicleType.toLowerCase() === vehicleType.toLowerCase();
  }
}