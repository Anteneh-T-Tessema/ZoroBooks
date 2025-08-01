import { EntityManager } from '@mikro-orm/core';
import { Customer } from '../models/Customer';
import { Invoice } from '../models/Invoice';
import { Organization } from '../models/Organization';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export interface RecurringInvoice {
  id: string;
  customerId: string;
  organizationId: string;
  subscriptionId?: string;
  templateId?: string;
  title: string;
  description?: string;
  status: RecurringInvoiceStatus;
  schedule: BillingSchedule;
  invoiceTemplate: InvoiceTemplate;
  pricing: PricingConfiguration;
  settings: RecurringInvoiceSettings;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
  nextBillingDate: Date;
  lastBillingDate?: Date;
  endDate?: Date;
  totalInvoicesGenerated: number;
  totalRevenue: number;
}

export interface BillingSchedule {
  frequency: BillingFrequency;
  interval: number; // e.g., every 2 months
  dayOfMonth?: number; // for monthly/quarterly/yearly
  dayOfWeek?: number; // for weekly (0 = Sunday)
  monthOfYear?: number; // for yearly (1 = January)
  timezone: string;
  startDate: Date;
  endDate?: Date;
  maxOccurrences?: number;
  skipWeekends: boolean;
  skipHolidays: boolean;
  holidayCalendar?: string;
}

export interface InvoiceTemplate {
  lineItems: RecurringLineItem[];
  taxConfiguration: TaxConfiguration;
  paymentTerms: string;
  dueInDays: number;
  currency: string;
  notes?: string;
  customFields?: CustomField[];
  branding?: BrandingConfiguration;
}

export interface RecurringLineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate?: number;
  discountType?: 'percentage' | 'fixed';
  discountValue?: number;
  category?: string;
  productId?: string;
  serviceId?: string;
  metadata?: Record<string, any>;
}

export interface TaxConfiguration {
  taxInclusive: boolean;
  defaultTaxRate?: number;
  taxExempt: boolean;
  taxExemptReason?: string;
  customTaxRules?: CustomTaxRule[];
}

export interface CustomTaxRule {
  id: string;
  name: string;
  rate: number;
  jurisdiction: string;
  applicableLineItems?: string[];
}

export interface PricingConfiguration {
  baseAmount?: number;
  setupFee?: number;
  trialPeriodDays?: number;
  discounts?: PricingDiscount[];
  priceAdjustments?: PriceAdjustment[];
  currency: string;
  allowProration: boolean;
  prorationType?: 'daily' | 'monthly';
}

export interface PricingDiscount {
  id: string;
  name: string;
  type: 'percentage' | 'fixed' | 'free_months';
  value: number;
  duration?: number; // in billing cycles
  conditions?: DiscountCondition[];
  startDate?: Date;
  endDate?: Date;
}

export interface DiscountCondition {
  type: 'minimum_amount' | 'customer_type' | 'payment_method' | 'custom';
  value: any;
  operator: 'equals' | 'greater_than' | 'less_than' | 'contains';
}

export interface PriceAdjustment {
  id: string;
  type: 'increase' | 'decrease';
  value: number;
  valueType: 'percentage' | 'fixed';
  effectiveDate: Date;
  reason: string;
  notifyCustomer: boolean;
  approvedBy?: string;
}

export interface RecurringInvoiceSettings {
  autoSend: boolean;
  sendReminderDays: number[];
  maxRetries: number;
  retryIntervalDays: number;
  pauseOnFailure: boolean;
  requirePaymentMethod: boolean;
  allowPartialPayments: boolean;
  gracePeriodDays: number;
  cancellationPolicy: CancellationPolicy;
  notifications: NotificationSettings;
}

export interface CancellationPolicy {
  allowCustomerCancellation: boolean;
  cancellationNoticeDays: number;
  refundPolicy: 'none' | 'prorated' | 'full';
  cancellationFee?: number;
  effectiveDate: 'immediate' | 'end_of_period';
}

export interface NotificationSettings {
  invoiceGenerated: boolean;
  paymentSuccessful: boolean;
  paymentFailed: boolean;
  subscriptionCancelled: boolean;
  priceChange: boolean;
  trialEnding: boolean;
  subscriptionExpiring: boolean;
}

export interface CustomField {
  id: string;
  name: string;
  type: 'text' | 'number' | 'date' | 'boolean' | 'select';
  value: any;
  required: boolean;
  options?: string[]; // for select type
}

export interface BrandingConfiguration {
  logoUrl?: string;
  primaryColor?: string;
  secondaryColor?: string;
  fontFamily?: string;
  customCss?: string;
  headerText?: string;
  footerText?: string;
}

export interface Subscription {
  id: string;
  customerId: string;
  organizationId: string;
  recurringInvoiceId: string;
  status: SubscriptionStatus;
  plan: SubscriptionPlan;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  trialStart?: Date;
  trialEnd?: Date;
  cancelledAt?: Date;
  cancelAtPeriodEnd: boolean;
  pausedAt?: Date;
  resumeAt?: Date;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  description?: string;
  features: string[];
  limitations?: PlanLimitation[];
  pricing: PricingConfiguration;
  billingSchedule: BillingSchedule;
  isActive: boolean;
  sortOrder: number;
}

export interface PlanLimitation {
  type: string;
  value: number;
  description: string;
}

export interface RecurringInvoicePreview {
  recurringInvoiceId: string;
  previewDate: Date;
  invoice: {
    invoiceNumber: string;
    issueDate: Date;
    dueDate: Date;
    lineItems: RecurringLineItem[];
    subtotal: number;
    taxAmount: number;
    discountAmount: number;
    total: number;
    currency: string;
  };
  schedule: {
    nextBillingDate: Date;
    billingCycle: string;
    remainingBillings?: number;
  };
}

export interface BillingHistory {
  recurringInvoiceId: string;
  invoices: GeneratedInvoice[];
  totalCount: number;
  totalRevenue: number;
  averageAmount: number;
  successRate: number;
  nextBillingDate: Date;
}

export interface GeneratedInvoice {
  id: string;
  invoiceNumber: string;
  issueDate: Date;
  dueDate: Date;
  amount: number;
  status: string;
  paymentDate?: Date;
  billingCycle: string;
  notes?: string;
}

export enum RecurringInvoiceStatus {
  DRAFT = 'draft',
  ACTIVE = 'active',
  PAUSED = 'paused',
  CANCELLED = 'cancelled',
  EXPIRED = 'expired',
  FAILED = 'failed'
}

export enum BillingFrequency {
  DAILY = 'daily',
  WEEKLY = 'weekly',
  MONTHLY = 'monthly',
  QUARTERLY = 'quarterly',
  SEMI_ANNUALLY = 'semi_annually',
  ANNUALLY = 'annually',
  CUSTOM = 'custom'
}

export enum SubscriptionStatus {
  TRIAL = 'trial',
  ACTIVE = 'active',
  PAST_DUE = 'past_due',
  CANCELLED = 'cancelled',
  PAUSED = 'paused',
  EXPIRED = 'expired'
}

export class RecurringBillingService {
  constructor(private em: EntityManager) {}

  /**
   * Create recurring invoice configuration
   */
  async createRecurringInvoice(
    customerId: string,
    organizationId: string,
    config: {
      title: string;
      description?: string;
      schedule: BillingSchedule;
      invoiceTemplate: InvoiceTemplate;
      pricing: PricingConfiguration;
      settings: RecurringInvoiceSettings;
      subscriptionId?: string;
      templateId?: string;
    }
  ): Promise<{ success: boolean; recurringInvoice?: RecurringInvoice; error?: string }> {
    try {
      // Validate customer and organization
      const customer = await this.em.findOne(Customer, { id: customerId });
      const organization = await this.em.findOne(Organization, { id: organizationId });

      if (!customer || !organization) {
        return { success: false, error: 'Customer or organization not found' };
      }

      // Validate schedule
      const scheduleValidation = this.validateBillingSchedule(config.schedule);
      if (!scheduleValidation.isValid) {
        return { success: false, error: scheduleValidation.error };
      }

      // Calculate next billing date
      const nextBillingDate = this.calculateNextBillingDate(config.schedule);

      // Create recurring invoice
      const recurringInvoice: RecurringInvoice = {
        id: this.generateId('ri'),
        customerId,
        organizationId,
        subscriptionId: config.subscriptionId,
        templateId: config.templateId,
        title: config.title,
        description: config.description,
        status: RecurringInvoiceStatus.DRAFT,
        schedule: config.schedule,
        invoiceTemplate: config.invoiceTemplate,
        pricing: config.pricing,
        settings: config.settings,
        createdAt: new Date(),
        updatedAt: new Date(),
        nextBillingDate,
        totalInvoicesGenerated: 0,
        totalRevenue: 0
      };

      // Save to database (in production)
      await this.saveRecurringInvoice(recurringInvoice);

      logger.log(LogLevel.INFO, LogCategory.API, 'Recurring invoice created', undefined, undefined, {
        recurringInvoiceId: recurringInvoice.id,
        customerId,
        organizationId,
        frequency: config.schedule.frequency,
        nextBillingDate
      });

      return {
        success: true,
        recurringInvoice
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to create recurring invoice', undefined, error instanceof Error ? error : undefined);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create recurring invoice'
      };
    }
  }

  /**
   * Update recurring invoice configuration
   */
  async updateRecurringInvoice(
    recurringInvoiceId: string,
    updates: Partial<RecurringInvoice>
  ): Promise<{ success: boolean; recurringInvoice?: RecurringInvoice; error?: string }> {
    try {
      const recurringInvoice = await this.getRecurringInvoice(recurringInvoiceId);
      if (!recurringInvoice) {
        return { success: false, error: 'Recurring invoice not found' };
      }

      // Apply updates
      Object.assign(recurringInvoice, updates);
      recurringInvoice.updatedAt = new Date();

      // Recalculate next billing date if schedule changed
      if (updates.schedule) {
        recurringInvoice.nextBillingDate = this.calculateNextBillingDate(updates.schedule);
      }

      // Save to database (in production)
      await this.saveRecurringInvoice(recurringInvoice);

      logger.log(LogLevel.INFO, LogCategory.API, 'Recurring invoice updated', undefined, undefined, {
        recurringInvoiceId,
        updatedFields: Object.keys(updates)
      });

      return {
        success: true,
        recurringInvoice
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to update recurring invoice', undefined, error instanceof Error ? error : undefined);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to update recurring invoice'
      };
    }
  }

  /**
   * Get recurring invoice by ID
   */
  async getRecurringInvoice(recurringInvoiceId: string): Promise<RecurringInvoice | null> {
    try {
      // In production, query from database
      // For now, return mock data
      return null;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to get recurring invoice', undefined, error instanceof Error ? error : undefined);
      return null;
    }
  }

  /**
   * Get customer's recurring invoices
   */
  async getCustomerRecurringInvoices(
    customerId: string,
    options: {
      status?: RecurringInvoiceStatus;
      limit?: number;
      offset?: number;
    } = {}
  ): Promise<{ recurringInvoices: RecurringInvoice[]; totalCount: number }> {
    try {
      // In production, query from database with filters
      const recurringInvoices: RecurringInvoice[] = [];
      const totalCount = 0;

      return {
        recurringInvoices,
        totalCount
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to get customer recurring invoices', undefined, error instanceof Error ? error : undefined);
      return {
        recurringInvoices: [],
        totalCount: 0
      };
    }
  }

  /**
   * Create subscription from recurring invoice
   */
  async createSubscription(
    recurringInvoiceId: string,
    planId?: string
  ): Promise<{ success: boolean; subscription?: Subscription; error?: string }> {
    try {
      const recurringInvoice = await this.getRecurringInvoice(recurringInvoiceId);
      if (!recurringInvoice) {
        return { success: false, error: 'Recurring invoice not found' };
      }

      // Get or create subscription plan
      let plan: SubscriptionPlan;
      if (planId) {
        const existingPlan = await this.getSubscriptionPlan(planId);
        if (!existingPlan) {
          return { success: false, error: 'Subscription plan not found' };
        }
        plan = existingPlan;
      } else {
        // Create plan from recurring invoice
        plan = this.createPlanFromRecurringInvoice(recurringInvoice);
      }

      // Calculate period dates
      const currentPeriodStart = new Date();
      const currentPeriodEnd = this.calculatePeriodEnd(currentPeriodStart, recurringInvoice.schedule);

      // Handle trial period
      let trialStart: Date | undefined;
      let trialEnd: Date | undefined;
      if (recurringInvoice.pricing.trialPeriodDays && recurringInvoice.pricing.trialPeriodDays > 0) {
        trialStart = new Date();
        trialEnd = new Date(trialStart.getTime() + recurringInvoice.pricing.trialPeriodDays * 24 * 60 * 60 * 1000);
      }

      // Create subscription
      const subscription: Subscription = {
        id: this.generateId('sub'),
        customerId: recurringInvoice.customerId,
        organizationId: recurringInvoice.organizationId,
        recurringInvoiceId,
        status: trialStart ? SubscriptionStatus.TRIAL : SubscriptionStatus.ACTIVE,
        plan,
        currentPeriodStart,
        currentPeriodEnd,
        trialStart,
        trialEnd,
        cancelAtPeriodEnd: false,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      // Save subscription (in production)
      await this.saveSubscription(subscription);

      // Update recurring invoice with subscription ID
      await this.updateRecurringInvoice(recurringInvoiceId, {
        subscriptionId: subscription.id,
        status: RecurringInvoiceStatus.ACTIVE
      });

      logger.log(LogLevel.INFO, LogCategory.API, 'Subscription created', undefined, undefined, {
        subscriptionId: subscription.id,
        recurringInvoiceId,
        customerId: subscription.customerId,
        status: subscription.status
      });

      return {
        success: true,
        subscription
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to create subscription', undefined, error instanceof Error ? error : undefined);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create subscription'
      };
    }
  }

  /**
   * Preview next invoice for recurring billing
   */
  async previewNextInvoice(recurringInvoiceId: string): Promise<RecurringInvoicePreview | null> {
    try {
      const recurringInvoice = await this.getRecurringInvoice(recurringInvoiceId);
      if (!recurringInvoice) {
        return null;
      }

      // Calculate invoice details
      const previewDate = new Date();
      const issueDate = recurringInvoice.nextBillingDate;
      const dueDate = new Date(issueDate.getTime() + recurringInvoice.invoiceTemplate.dueInDays * 24 * 60 * 60 * 1000);

      // Calculate amounts
      const subtotal = recurringInvoice.invoiceTemplate.lineItems.reduce((sum, item) => {
        let itemTotal = item.quantity * item.unitPrice;
        
        // Apply discounts
        if (item.discountType && item.discountValue) {
          if (item.discountType === 'percentage') {
            itemTotal *= (1 - item.discountValue / 100);
          } else {
            itemTotal -= item.discountValue;
          }
        }
        
        return sum + itemTotal;
      }, 0);

      // Calculate tax
      const taxAmount = this.calculateTaxAmount(subtotal, recurringInvoice.invoiceTemplate.taxConfiguration);

      // Apply pricing discounts
      const discountAmount = this.calculateDiscountAmount(subtotal, recurringInvoice.pricing.discounts || []);

      const total = subtotal + taxAmount - discountAmount;

      // Calculate next billing date after this one
      const nextBillingDate = this.calculateNextBillingDate(
        recurringInvoice.schedule,
        recurringInvoice.nextBillingDate
      );

      const preview: RecurringInvoicePreview = {
        recurringInvoiceId,
        previewDate,
        invoice: {
          invoiceNumber: this.generateInvoiceNumber(),
          issueDate,
          dueDate,
          lineItems: recurringInvoice.invoiceTemplate.lineItems,
          subtotal,
          taxAmount,
          discountAmount,
          total,
          currency: recurringInvoice.invoiceTemplate.currency
        },
        schedule: {
          nextBillingDate,
          billingCycle: this.getBillingCycleDescription(recurringInvoice.schedule),
          remainingBillings: this.calculateRemainingBillings(recurringInvoice)
        }
      };

      return preview;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to preview next invoice', undefined, error instanceof Error ? error : undefined);
      return null;
    }
  }

  /**
   * Get billing history for recurring invoice
   */
  async getBillingHistory(
    recurringInvoiceId: string,
    options: {
      limit?: number;
      offset?: number;
    } = {}
  ): Promise<BillingHistory | null> {
    try {
      const recurringInvoice = await this.getRecurringInvoice(recurringInvoiceId);
      if (!recurringInvoice) {
        return null;
      }

      // In production, query generated invoices from database
      const invoices: GeneratedInvoice[] = [];
      const totalCount = invoices.length;
      const totalRevenue = invoices.reduce((sum, inv) => sum + inv.amount, 0);
      const averageAmount = totalCount > 0 ? totalRevenue / totalCount : 0;
      const successfulInvoices = invoices.filter(inv => inv.status === 'paid').length;
      const successRate = totalCount > 0 ? (successfulInvoices / totalCount) * 100 : 0;

      const history: BillingHistory = {
        recurringInvoiceId,
        invoices,
        totalCount,
        totalRevenue,
        averageAmount,
        successRate,
        nextBillingDate: recurringInvoice.nextBillingDate
      };

      return history;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to get billing history', undefined, error instanceof Error ? error : undefined);
      return null;
    }
  }

  /**
   * Pause recurring invoice
   */
  async pauseRecurringInvoice(
    recurringInvoiceId: string,
    reason?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const result = await this.updateRecurringInvoice(recurringInvoiceId, {
        status: RecurringInvoiceStatus.PAUSED,
        metadata: { pausedAt: new Date(), pauseReason: reason }
      });

      if (result.success) {
        logger.log(LogLevel.INFO, LogCategory.API, 'Recurring invoice paused', undefined, undefined, {
          recurringInvoiceId,
          reason
        });
      }

      return result;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to pause recurring invoice', undefined, error instanceof Error ? error : undefined);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to pause recurring invoice'
      };
    }
  }

  /**
   * Resume recurring invoice
   */
  async resumeRecurringInvoice(recurringInvoiceId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const recurringInvoice = await this.getRecurringInvoice(recurringInvoiceId);
      if (!recurringInvoice) {
        return { success: false, error: 'Recurring invoice not found' };
      }

      // Recalculate next billing date
      const nextBillingDate = this.calculateNextBillingDate(recurringInvoice.schedule);

      const result = await this.updateRecurringInvoice(recurringInvoiceId, {
        status: RecurringInvoiceStatus.ACTIVE,
        nextBillingDate,
        metadata: { ...recurringInvoice.metadata, resumedAt: new Date() }
      });

      if (result.success) {
        logger.log(LogLevel.INFO, LogCategory.API, 'Recurring invoice resumed', undefined, undefined, {
          recurringInvoiceId,
          nextBillingDate
        });
      }

      return result;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to resume recurring invoice', undefined, error instanceof Error ? error : undefined);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to resume recurring invoice'
      };
    }
  }  // Pri
vate helper methods
  private validateBillingSchedule(schedule: BillingSchedule): { isValid: boolean; error?: string } {
    // Validate frequency
    if (!Object.values(BillingFrequency).includes(schedule.frequency)) {
      return { isValid: false, error: 'Invalid billing frequency' };
    }

    // Validate interval
    if (schedule.interval < 1 || schedule.interval > 12) {
      return { isValid: false, error: 'Interval must be between 1 and 12' };
    }

    // Validate day of month for monthly/quarterly/yearly
    if ([BillingFrequency.MONTHLY, BillingFrequency.QUARTERLY, BillingFrequency.ANNUALLY].includes(schedule.frequency)) {
      if (schedule.dayOfMonth && (schedule.dayOfMonth < 1 || schedule.dayOfMonth > 31)) {
        return { isValid: false, error: 'Day of month must be between 1 and 31' };
      }
    }

    // Validate day of week for weekly
    if (schedule.frequency === BillingFrequency.WEEKLY) {
      if (schedule.dayOfWeek !== undefined && (schedule.dayOfWeek < 0 || schedule.dayOfWeek > 6)) {
        return { isValid: false, error: 'Day of week must be between 0 (Sunday) and 6 (Saturday)' };
      }
    }

    // Validate month of year for yearly
    if (schedule.frequency === BillingFrequency.ANNUALLY) {
      if (schedule.monthOfYear && (schedule.monthOfYear < 1 || schedule.monthOfYear > 12)) {
        return { isValid: false, error: 'Month of year must be between 1 and 12' };
      }
    }

    // Validate start date
    if (schedule.startDate < new Date()) {
      return { isValid: false, error: 'Start date cannot be in the past' };
    }

    // Validate end date
    if (schedule.endDate && schedule.endDate <= schedule.startDate) {
      return { isValid: false, error: 'End date must be after start date' };
    }

    return { isValid: true };
  }

  private calculateNextBillingDate(schedule: BillingSchedule, fromDate?: Date): Date {
    const baseDate = fromDate || schedule.startDate || new Date();
    let nextDate = new Date(baseDate);

    switch (schedule.frequency) {
      case BillingFrequency.DAILY:
        nextDate.setDate(nextDate.getDate() + schedule.interval);
        break;

      case BillingFrequency.WEEKLY:
        const targetDayOfWeek = schedule.dayOfWeek || nextDate.getDay();
        const daysUntilTarget = (targetDayOfWeek - nextDate.getDay() + 7) % 7;
        nextDate.setDate(nextDate.getDate() + daysUntilTarget + (schedule.interval - 1) * 7);
        break;

      case BillingFrequency.MONTHLY:
        nextDate.setMonth(nextDate.getMonth() + schedule.interval);
        if (schedule.dayOfMonth) {
          nextDate.setDate(Math.min(schedule.dayOfMonth, this.getDaysInMonth(nextDate)));
        }
        break;

      case BillingFrequency.QUARTERLY:
        nextDate.setMonth(nextDate.getMonth() + schedule.interval * 3);
        if (schedule.dayOfMonth) {
          nextDate.setDate(Math.min(schedule.dayOfMonth, this.getDaysInMonth(nextDate)));
        }
        break;

      case BillingFrequency.SEMI_ANNUALLY:
        nextDate.setMonth(nextDate.getMonth() + schedule.interval * 6);
        if (schedule.dayOfMonth) {
          nextDate.setDate(Math.min(schedule.dayOfMonth, this.getDaysInMonth(nextDate)));
        }
        break;

      case BillingFrequency.ANNUALLY:
        nextDate.setFullYear(nextDate.getFullYear() + schedule.interval);
        if (schedule.monthOfYear) {
          nextDate.setMonth(schedule.monthOfYear - 1);
        }
        if (schedule.dayOfMonth) {
          nextDate.setDate(Math.min(schedule.dayOfMonth, this.getDaysInMonth(nextDate)));
        }
        break;
    }

    // Handle weekend skipping
    if (schedule.skipWeekends) {
      nextDate = this.adjustForWeekends(nextDate);
    }

    // Handle holiday skipping
    if (schedule.skipHolidays && schedule.holidayCalendar) {
      nextDate = this.adjustForHolidays(nextDate, schedule.holidayCalendar);
    }

    return nextDate;
  }

  private calculatePeriodEnd(periodStart: Date, schedule: BillingSchedule): Date {
    return this.calculateNextBillingDate(schedule, periodStart);
  }

  private calculateTaxAmount(subtotal: number, taxConfig: TaxConfiguration): number {
    if (taxConfig.taxExempt) {
      return 0;
    }

    let taxAmount = 0;

    // Apply default tax rate
    if (taxConfig.defaultTaxRate) {
      taxAmount += subtotal * (taxConfig.defaultTaxRate / 100);
    }

    // Apply custom tax rules
    if (taxConfig.customTaxRules) {
      taxConfig.customTaxRules.forEach(rule => {
        taxAmount += subtotal * (rule.rate / 100);
      });
    }

    return taxAmount;
  }

  private calculateDiscountAmount(subtotal: number, discounts: PricingDiscount[]): number {
    let discountAmount = 0;

    discounts.forEach(discount => {
      // Check if discount is currently valid
      const now = new Date();
      if (discount.startDate && discount.startDate > now) return;
      if (discount.endDate && discount.endDate < now) return;

      switch (discount.type) {
        case 'percentage':
          discountAmount += subtotal * (discount.value / 100);
          break;
        case 'fixed':
          discountAmount += discount.value;
          break;
        case 'free_months':
          // Handle free months discount (would need billing cycle context)
          break;
      }
    });

    return Math.min(discountAmount, subtotal); // Don't exceed subtotal
  }

  private calculateRemainingBillings(recurringInvoice: RecurringInvoice): number | undefined {
    if (!recurringInvoice.schedule.maxOccurrences) {
      return undefined;
    }

    return Math.max(0, recurringInvoice.schedule.maxOccurrences - recurringInvoice.totalInvoicesGenerated);
  }

  private getBillingCycleDescription(schedule: BillingSchedule): string {
    const interval = schedule.interval > 1 ? `${schedule.interval} ` : '';
    
    switch (schedule.frequency) {
      case BillingFrequency.DAILY:
        return `Every ${interval}day${schedule.interval > 1 ? 's' : ''}`;
      case BillingFrequency.WEEKLY:
        return `Every ${interval}week${schedule.interval > 1 ? 's' : ''}`;
      case BillingFrequency.MONTHLY:
        return `Every ${interval}month${schedule.interval > 1 ? 's' : ''}`;
      case BillingFrequency.QUARTERLY:
        return `Every ${interval}quarter${schedule.interval > 1 ? 's' : ''}`;
      case BillingFrequency.SEMI_ANNUALLY:
        return `Every ${interval}6 months`;
      case BillingFrequency.ANNUALLY:
        return `Every ${interval}year${schedule.interval > 1 ? 's' : ''}`;
      default:
        return 'Custom schedule';
    }
  }

  private createPlanFromRecurringInvoice(recurringInvoice: RecurringInvoice): SubscriptionPlan {
    return {
      id: this.generateId('plan'),
      name: recurringInvoice.title,
      description: recurringInvoice.description,
      features: [], // Would be populated from line items or metadata
      pricing: recurringInvoice.pricing,
      billingSchedule: recurringInvoice.schedule,
      isActive: true,
      sortOrder: 0
    };
  }

  private getDaysInMonth(date: Date): number {
    return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  }

  private adjustForWeekends(date: Date): Date {
    const dayOfWeek = date.getDay();
    
    // If Saturday (6), move to Monday
    if (dayOfWeek === 6) {
      date.setDate(date.getDate() + 2);
    }
    // If Sunday (0), move to Monday
    else if (dayOfWeek === 0) {
      date.setDate(date.getDate() + 1);
    }
    
    return date;
  }

  private adjustForHolidays(date: Date, holidayCalendar: string): Date {
    // In production, this would check against a holiday calendar service
    // For now, just return the original date
    return date;
  }

  private async saveRecurringInvoice(recurringInvoice: RecurringInvoice): Promise<void> {
    // In production, save to database
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Recurring invoice saved', undefined, undefined, {
      recurringInvoiceId: recurringInvoice.id
    });
  }

  private async saveSubscription(subscription: Subscription): Promise<void> {
    // In production, save to database
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Subscription saved', undefined, undefined, {
      subscriptionId: subscription.id
    });
  }

  private async getSubscriptionPlan(planId: string): Promise<SubscriptionPlan | null> {
    // In production, query from database
    return null;
  }

  private generateId(prefix: string): string {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateInvoiceNumber(): string {
    return `INV-${Date.now().toString().slice(-6)}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`;
  }
}