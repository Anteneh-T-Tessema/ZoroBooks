import { EntityManager } from '@mikro-orm/core';
import { Customer } from '../models/Customer';
import { Organization } from '../models/Organization';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export interface TaxJurisdiction {
  id: string;
  name: string;
  country: string;
  state?: string;
  city?: string;
  postalCode?: string;
  taxTypes: TaxType[];
  isActive: boolean;
}

export interface TaxType {
  id: string;
  name: string;
  type: 'sales_tax' | 'vat' | 'gst' | 'excise' | 'customs' | 'other';
  rate: number;
  isCompound: boolean; // Tax calculated on tax-inclusive amount
  applicableToProducts: boolean;
  applicableToServices: boolean;
  exemptionCodes: string[];
  effectiveDate: Date;
  expiryDate?: Date;
}

export interface TaxExemption {
  customerId: string;
  exemptionType: 'full' | 'partial' | 'product_specific' | 'service_specific';
  exemptionCode: string;
  certificateNumber?: string;
  validFrom: Date;
  validUntil?: Date;
  applicableJurisdictions: string[];
  applicableTaxTypes: string[];
  exemptionPercentage?: number; // For partial exemptions
}

export interface TaxCalculationRequest {
  customerId: string;
  organizationId: string;
  lineItems: TaxLineItem[];
  billingAddress: Address;
  shippingAddress?: Address;
  transactionDate: Date;
  currency: string;
}

export interface TaxLineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  productType: 'product' | 'service';
  taxCategory?: string;
  exemptionCode?: string;
}

export interface Address {
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface TaxCalculationResult {
  subtotal: number;
  totalTaxAmount: number;
  totalAmount: number;
  currency: string;
  taxBreakdown: TaxBreakdownItem[];
  exemptionsApplied: AppliedExemption[];
  jurisdiction: TaxJurisdiction;
  calculationDate: Date;
  isValid: boolean;
  warnings: string[];
}

export interface TaxBreakdownItem {
  taxType: TaxType;
  taxableAmount: number;
  taxRate: number;
  taxAmount: number;
  jurisdiction: string;
  isExempt: boolean;
  exemptionReason?: string;
}

export interface AppliedExemption {
  exemptionCode: string;
  exemptionType: string;
  taxTypesAffected: string[];
  amountExempted: number;
  certificateNumber?: string;
}

export interface TaxRateProvider {
  name: string;
  getTaxRates(address: Address, date: Date): Promise<TaxJurisdiction>;
  validateAddress(address: Address): Promise<{ isValid: boolean; normalizedAddress?: Address }>;
  isHealthy(): Promise<boolean>;
}

export class TaxCalculationService {
  private taxRateProviders: Map<string, TaxRateProvider> = new Map();
  private jurisdictionCache: Map<string, TaxJurisdiction> = new Map();
  private exemptionsCache: Map<string, TaxExemption[]> = new Map();

  constructor(private em: EntityManager) {
    this.initializeTaxProviders();
  }

  /**
   * Calculate taxes for an invoice or transaction
   */
  async calculateTax(request: TaxCalculationRequest): Promise<TaxCalculationResult> {
    try {
      // Validate customer and organization
      const customer = await this.em.findOne(Customer, { id: request.customerId });
      const organization = await this.em.findOne(Organization, { id: request.organizationId });

      if (!customer || !organization) {
        throw new Error('Customer or organization not found');
      }

      // Determine tax jurisdiction based on addresses
      const jurisdiction = await this.determineTaxJurisdiction(
        request.billingAddress,
        request.shippingAddress,
        organization,
        request.transactionDate
      );

      // Get customer tax exemptions
      const exemptions = await this.getCustomerTaxExemptions(request.customerId, jurisdiction.id);

      // Calculate subtotal
      const subtotal = request.lineItems.reduce((sum, item) => sum + item.totalAmount, 0);

      // Calculate taxes for each line item
      const taxBreakdown: TaxBreakdownItem[] = [];
      const exemptionsApplied: AppliedExemption[] = [];
      const warnings: string[] = [];

      let totalTaxAmount = 0;

      for (const lineItem of request.lineItems) {
        const itemTaxResult = await this.calculateLineItemTax(
          lineItem,
          jurisdiction,
          exemptions,
          request.transactionDate
        );

        taxBreakdown.push(...itemTaxResult.breakdown);
        exemptionsApplied.push(...itemTaxResult.exemptions);
        warnings.push(...itemTaxResult.warnings);
        totalTaxAmount += itemTaxResult.totalTax;
      }

      // Consolidate tax breakdown by tax type
      const consolidatedBreakdown = this.consolidateTaxBreakdown(taxBreakdown);

      const result: TaxCalculationResult = {
        subtotal,
        totalTaxAmount,
        totalAmount: subtotal + totalTaxAmount,
        currency: request.currency,
        taxBreakdown: consolidatedBreakdown,
        exemptionsApplied: this.consolidateExemptions(exemptionsApplied),
        jurisdiction,
        calculationDate: new Date(),
        isValid: warnings.length === 0,
        warnings
      };

      logger.log(LogLevel.INFO, LogCategory.ACCOUNTING, 'Tax calculation completed', undefined, undefined, {
        customerId: request.customerId,
        subtotal,
        totalTaxAmount,
        jurisdiction: jurisdiction.name,
        exemptionsCount: exemptionsApplied.length
      });

      return result;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Tax calculation failed', undefined, error instanceof Error ? error : undefined, {
        customerId: request.customerId,
        organizationId: request.organizationId
      });
      throw error;
    }
  }

  /**
   * Get tax rates for a specific address and date
   */
  async getTaxRatesForAddress(address: Address, date: Date = new Date()): Promise<TaxJurisdiction> {
    try {
      const cacheKey = `${address.country}_${address.state}_${address.city}_${address.postalCode}`;
      const cachedJurisdiction = this.jurisdictionCache.get(cacheKey);

      if (cachedJurisdiction) {
        return cachedJurisdiction;
      }

      // Try each tax rate provider until we get a result
      for (const [name, provider] of this.taxRateProviders.entries()) {
        try {
          const jurisdiction = await provider.getTaxRates(address, date);
          this.jurisdictionCache.set(cacheKey, jurisdiction);
          return jurisdiction;
        } catch (error) {
          logger.log(LogLevel.WARN, LogCategory.ACCOUNTING, `Tax rate provider ${name} failed`, undefined, error instanceof Error ? error : undefined);
          continue;
        }
      }

      // Fallback to default jurisdiction if all providers fail
      return this.getDefaultJurisdiction(address);

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Failed to get tax rates for address', undefined, error instanceof Error ? error : undefined, { address });
      throw error;
    }
  }

  /**
   * Validate tax exemption certificate
   */
  async validateTaxExemption(
    customerId: string,
    exemptionCode: string,
    certificateNumber?: string
  ): Promise<{
    isValid: boolean;
    exemption?: TaxExemption;
    validationErrors: string[];
  }> {
    try {
      const exemptions = await this.getCustomerTaxExemptions(customerId);
      const exemption = exemptions.find(e => e.exemptionCode === exemptionCode);

      if (!exemption) {
        return {
          isValid: false,
          validationErrors: ['Exemption code not found for customer']
        };
      }

      const validationErrors: string[] = [];
      const now = new Date();

      // Check validity dates
      if (exemption.validFrom > now) {
        validationErrors.push('Exemption is not yet effective');
      }

      if (exemption.validUntil && exemption.validUntil < now) {
        validationErrors.push('Exemption has expired');
      }

      // Check certificate number if required
      if (exemption.certificateNumber && certificateNumber !== exemption.certificateNumber) {
        validationErrors.push('Certificate number does not match');
      }

      return {
        isValid: validationErrors.length === 0,
        exemption,
        validationErrors
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Tax exemption validation failed', undefined, error instanceof Error ? error : undefined);
      return {
        isValid: false,
        validationErrors: ['Validation system error']
      };
    }
  }

  /**
   * Get tax summary for reporting period
   */
  async getTaxSummaryForPeriod(
    organizationId: string,
    startDate: Date,
    endDate: Date,
    jurisdiction?: string
  ): Promise<{
    totalTaxCollected: number;
    totalTaxableAmount: number;
    taxByType: Record<string, { amount: number; taxableAmount: number; rate: number }>;
    taxByJurisdiction: Record<string, { amount: number; taxableAmount: number }>;
    exemptionsGranted: number;
    transactionCount: number;
  }> {
    try {
      // In a real implementation, this would query tax records from database
      // For now, return a mock summary
      const summary = {
        totalTaxCollected: 0,
        totalTaxableAmount: 0,
        taxByType: {} as Record<string, { amount: number; taxableAmount: number; rate: number }>,
        taxByJurisdiction: {} as Record<string, { amount: number; taxableAmount: number }>,
        exemptionsGranted: 0,
        transactionCount: 0
      };

      logger.log(LogLevel.INFO, LogCategory.ACCOUNTING, 'Tax summary generated', undefined, undefined, {
        organizationId,
        startDate,
        endDate,
        jurisdiction
      });

      return summary;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Tax summary generation failed', undefined, error instanceof Error ? error : undefined);
      throw error;
    }
  }

  /**
   * Create or update tax exemption for customer
   */
  async createTaxExemption(exemption: Omit<TaxExemption, 'customerId'> & { customerId: string }): Promise<{
    success: boolean;
    exemptionId?: string;
    error?: string;
  }> {
    try {
      // Validate customer exists
      const customer = await this.em.findOne(Customer, { id: exemption.customerId });
      if (!customer) {
        return {
          success: false,
          error: 'Customer not found'
        };
      }

      // In a real implementation, this would store the exemption in database
      const exemptionId = `exemption_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      // Clear cache for this customer
      this.exemptionsCache.delete(exemption.customerId);

      logger.log(LogLevel.INFO, LogCategory.ACCOUNTING, 'Tax exemption created', undefined, undefined, {
        customerId: exemption.customerId,
        exemptionType: exemption.exemptionType,
        exemptionCode: exemption.exemptionCode
      });

      return {
        success: true,
        exemptionId
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Tax exemption creation failed', undefined, error instanceof Error ? error : undefined);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Exemption creation failed'
      };
    }
  }

  // Private helper methods
  private async determineTaxJurisdiction(
    billingAddress: Address,
    shippingAddress: Address | undefined,
    organization: Organization,
    transactionDate: Date
  ): Promise<TaxJurisdiction> {
    // Use shipping address if available, otherwise billing address
    const taxAddress = shippingAddress || billingAddress;
    
    // Get jurisdiction based on address
    return await this.getTaxRatesForAddress(taxAddress, transactionDate);
  }

  private async getCustomerTaxExemptions(customerId: string, jurisdictionId?: string): Promise<TaxExemption[]> {
    const cacheKey = `${customerId}_${jurisdictionId || 'all'}`;
    const cached = this.exemptionsCache.get(cacheKey);
    
    if (cached) {
      return cached;
    }

    // In a real implementation, this would query exemptions from database
    const exemptions: TaxExemption[] = [];
    
    this.exemptionsCache.set(cacheKey, exemptions);
    return exemptions;
  }

  private async calculateLineItemTax(
    lineItem: TaxLineItem,
    jurisdiction: TaxJurisdiction,
    exemptions: TaxExemption[],
    transactionDate: Date
  ): Promise<{
    breakdown: TaxBreakdownItem[];
    exemptions: AppliedExemption[];
    warnings: string[];
    totalTax: number;
  }> {
    const breakdown: TaxBreakdownItem[] = [];
    const appliedExemptions: AppliedExemption[] = [];
    const warnings: string[] = [];
    let totalTax = 0;

    // Check if line item has specific exemption
    const itemExemption = exemptions.find(e => 
      e.exemptionCode === lineItem.exemptionCode ||
      (e.exemptionType === 'product_specific' && lineItem.productType === 'product') ||
      (e.exemptionType === 'service_specific' && lineItem.productType === 'service')
    );

    for (const taxType of jurisdiction.taxTypes) {
      // Check if tax type applies to this product/service type
      const isApplicable = (
        (lineItem.productType === 'product' && taxType.applicableToProducts) ||
        (lineItem.productType === 'service' && taxType.applicableToServices)
      );

      if (!isApplicable) {
        continue;
      }

      // Check if tax type is currently effective
      if (taxType.effectiveDate > transactionDate || 
          (taxType.expiryDate && taxType.expiryDate < transactionDate)) {
        warnings.push(`Tax type ${taxType.name} is not effective for transaction date`);
        continue;
      }

      let taxableAmount = lineItem.totalAmount;
      let isExempt = false;
      let exemptionReason: string | undefined;

      // Apply exemptions
      if (itemExemption) {
        if (itemExemption.exemptionType === 'full' || 
            itemExemption.applicableTaxTypes.includes(taxType.id)) {
          
          if (itemExemption.exemptionPercentage) {
            // Partial exemption
            const exemptionAmount = taxableAmount * (itemExemption.exemptionPercentage / 100);
            taxableAmount -= exemptionAmount;
            exemptionReason = `${itemExemption.exemptionPercentage}% exemption applied`;
          } else {
            // Full exemption
            isExempt = true;
            taxableAmount = 0;
            exemptionReason = 'Full exemption applied';
          }

          appliedExemptions.push({
            exemptionCode: itemExemption.exemptionCode,
            exemptionType: itemExemption.exemptionType,
            taxTypesAffected: [taxType.id],
            amountExempted: lineItem.totalAmount - taxableAmount,
            certificateNumber: itemExemption.certificateNumber
          });
        }
      }

      // Calculate tax amount
      let taxAmount = 0;
      if (!isExempt && taxableAmount > 0) {
        if (taxType.isCompound) {
          // Compound tax calculated on tax-inclusive amount
          taxAmount = (taxableAmount * taxType.rate) / (1 + taxType.rate);
        } else {
          // Simple tax
          taxAmount = taxableAmount * (taxType.rate / 100);
        }
      }

      breakdown.push({
        taxType,
        taxableAmount,
        taxRate: taxType.rate,
        taxAmount,
        jurisdiction: jurisdiction.name,
        isExempt,
        exemptionReason
      });

      totalTax += taxAmount;
    }

    return {
      breakdown,
      exemptions: appliedExemptions,
      warnings,
      totalTax
    };
  }

  private consolidateTaxBreakdown(breakdown: TaxBreakdownItem[]): TaxBreakdownItem[] {
    const consolidated = new Map<string, TaxBreakdownItem>();

    for (const item of breakdown) {
      const key = `${item.taxType.id}_${item.jurisdiction}`;
      const existing = consolidated.get(key);

      if (existing) {
        existing.taxableAmount += item.taxableAmount;
        existing.taxAmount += item.taxAmount;
      } else {
        consolidated.set(key, { ...item });
      }
    }

    return Array.from(consolidated.values());
  }

  private consolidateExemptions(exemptions: AppliedExemption[]): AppliedExemption[] {
    const consolidated = new Map<string, AppliedExemption>();

    for (const exemption of exemptions) {
      const existing = consolidated.get(exemption.exemptionCode);

      if (existing) {
        existing.amountExempted += exemption.amountExempted;
        existing.taxTypesAffected = [...new Set([...existing.taxTypesAffected, ...exemption.taxTypesAffected])];
      } else {
        consolidated.set(exemption.exemptionCode, { ...exemption });
      }
    }

    return Array.from(consolidated.values());
  }

  private getDefaultJurisdiction(address: Address): TaxJurisdiction {
    // Return a default jurisdiction when external providers fail
    return {
      id: `default_${address.country}_${address.state}`,
      name: `${address.state}, ${address.country}`,
      country: address.country,
      state: address.state,
      taxTypes: [
        {
          id: 'default_sales_tax',
          name: 'Sales Tax',
          type: 'sales_tax',
          rate: 8.5, // Default rate
          isCompound: false,
          applicableToProducts: true,
          applicableToServices: true,
          exemptionCodes: [],
          effectiveDate: new Date('2020-01-01')
        }
      ],
      isActive: true
    };
  }

  private initializeTaxProviders(): void {
    // Initialize mock provider for testing
    this.taxRateProviders.set('mock', new MockTaxRateProvider());

    // Initialize real providers if API keys are available
    if (process.env.AVALARA_API_KEY) {
      this.taxRateProviders.set('avalara', new AvalaraTaxProvider(process.env.AVALARA_API_KEY));
    }

    if (process.env.TAXJAR_API_KEY) {
      this.taxRateProviders.set('taxjar', new TaxJarProvider(process.env.TAXJAR_API_KEY));
    }
  }
}

// Tax rate provider implementations
class MockTaxRateProvider implements TaxRateProvider {
  name = 'Mock Tax Provider';

  async getTaxRates(address: Address, date: Date): Promise<TaxJurisdiction> {
    // Mock tax rates based on address
    const taxRates: Record<string, number> = {
      'CA': 8.75, // California
      'NY': 8.0,  // New York
      'TX': 6.25, // Texas
      'FL': 6.0,  // Florida
      'WA': 6.5   // Washington
    };

    const rate = taxRates[address.state] || 5.0;

    return {
      id: `mock_${address.country}_${address.state}`,
      name: `${address.state}, ${address.country}`,
      country: address.country,
      state: address.state,
      city: address.city,
      postalCode: address.postalCode,
      taxTypes: [
        {
          id: `sales_tax_${address.state}`,
          name: 'Sales Tax',
          type: 'sales_tax',
          rate,
          isCompound: false,
          applicableToProducts: true,
          applicableToServices: true,
          exemptionCodes: ['RESALE', 'NONPROFIT', 'GOVERNMENT'],
          effectiveDate: new Date('2020-01-01')
        }
      ],
      isActive: true
    };
  }

  async validateAddress(address: Address): Promise<{ isValid: boolean; normalizedAddress?: Address }> {
    return {
      isValid: true,
      normalizedAddress: address
    };
  }

  async isHealthy(): Promise<boolean> {
    return true;
  }
}

class AvalaraTaxProvider implements TaxRateProvider {
  name = 'Avalara';

  constructor(private apiKey: string) {}

  async getTaxRates(address: Address, date: Date): Promise<TaxJurisdiction> {
    // Implementation would call Avalara API
    throw new Error('Avalara integration not implemented in this demo');
  }

  async validateAddress(address: Address): Promise<{ isValid: boolean; normalizedAddress?: Address }> {
    // Implementation would call Avalara address validation API
    return { isValid: true, normalizedAddress: address };
  }

  async isHealthy(): Promise<boolean> {
    return false; // Not implemented
  }
}

class TaxJarProvider implements TaxRateProvider {
  name = 'TaxJar';

  constructor(private apiKey: string) {}

  async getTaxRates(address: Address, date: Date): Promise<TaxJurisdiction> {
    // Implementation would call TaxJar API
    throw new Error('TaxJar integration not implemented in this demo');
  }

  async validateAddress(address: Address): Promise<{ isValid: boolean; normalizedAddress?: Address }> {
    return { isValid: true, normalizedAddress: address };
  }

  async isHealthy(): Promise<boolean> {
    return false; // Not implemented
  }
}