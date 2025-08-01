import { Entity, PrimaryKey, Property, ManyToOne, Index } from '@mikro-orm/core';
import { v4 } from 'uuid';
import { Invoice } from './Invoice';
import { ChartOfAccount } from './ChartOfAccount';

@Entity()
export class InvoiceLineItem {
  @PrimaryKey()
  id: string = v4();

  @ManyToOne(() => Invoice)
  @Index()
  invoice!: Invoice;

  @Property({ type: 'text' })
  description!: string;

  @Property({ type: 'decimal', precision: 10, scale: 3, default: 1 })
  quantity: number = 1;

  @Property({ type: 'decimal', precision: 15, scale: 2 })
  unitPrice!: number;

  @Property({ type: 'decimal', precision: 5, scale: 4, default: 0 })
  taxRate: number = 0;

  @Property({ type: 'decimal', precision: 15, scale: 2 })
  total!: number;

  @ManyToOne(() => ChartOfAccount, { nullable: true })
  @Index()
  account?: ChartOfAccount;

  @Property()
  createdAt: Date = new Date();

  // AI Agent Methods
  calculateTotal(): void {
    this.total = this.quantity * this.unitPrice;
  }

  getTaxAmount(): number {
    return this.total * this.taxRate;
  }

  getNetAmount(): number {
    return this.total - this.getTaxAmount();
  }

  // AI-powered product/service categorization
  async suggestAccount(): Promise<ChartOfAccount | null> {
    // This would use AI to suggest the appropriate account based on description
    // For now, return null - would be implemented with ML service
    return null;
  }

  // AI-powered pricing analysis
  async getPricingInsights(): Promise<{
    isCompetitive: boolean;
    suggestedPrice?: number;
    confidence: number;
    reasoning: string;
  }> {
    // This would analyze pricing against historical data and market rates
    // Mock implementation for now
    const avgPrice = this.unitPrice; // Would come from historical analysis
    const variance = Math.abs(this.unitPrice - avgPrice) / avgPrice;
    
    return {
      isCompetitive: variance < 0.2,
      suggestedPrice: variance > 0.2 ? avgPrice : undefined,
      confidence: 0.75,
      reasoning: variance > 0.2 
        ? `Price is ${variance > 0 ? 'above' : 'below'} market average by ${(variance * 100).toFixed(1)}%`
        : 'Price is within competitive range'
    };
  }

  // Validate line item data
  validate(): string[] {
    const errors: string[] = [];
    
    if (!this.description || this.description.trim().length === 0) {
      errors.push('Description is required');
    }
    
    if (this.quantity <= 0) {
      errors.push('Quantity must be greater than zero');
    }
    
    if (this.unitPrice < 0) {
      errors.push('Unit price cannot be negative');
    }
    
    if (this.taxRate < 0 || this.taxRate > 1) {
      errors.push('Tax rate must be between 0 and 100%');
    }
    
    return errors;
  }

  // AI-powered description enhancement
  async enhanceDescription(): Promise<string> {
    // This would use AI to improve the description for clarity and professionalism
    // Mock implementation for now
    const enhanced = this.description
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');
    
    return enhanced;
  }
}