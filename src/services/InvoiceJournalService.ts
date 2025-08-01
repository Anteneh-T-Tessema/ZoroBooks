import { EntityManager } from '@mikro-orm/core';
import { Invoice } from '../models/Invoice';
import { Payment, PaymentStatus } from '../models/Payment';
import { Customer } from '../models/Customer';
import { Organization } from '../models/Organization';
import { JournalService } from './JournalService';
import { AccountService } from './AccountService';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export interface JournalEntryConfig {
  accountsReceivableAccountId: string;
  revenueAccountId: string;
  taxLiabilityAccountId: string;
  discountAccountId: string;
  bankAccountId: string;
  unearnedRevenueAccountId: string;
}

export interface InvoiceJournalEntry {
  invoiceId: string;
  journalEntryId: string;
  entryType: 'invoice_creation' | 'payment_received' | 'payment_refund' | 'invoice_void';
  amount: number;
  currency: string;
  createdAt: Date;
  metadata?: Record<string, any>;
}

export interface TaxLiabilityEntry {
  invoiceId: string;
  taxType: string;
  taxRate: number;
  taxableAmount: number;
  taxAmount: number;
  taxAccountId: string;
  jurisdiction: string;
}

export interface AccountsReceivableEntry {
  customerId: string;
  invoiceId: string;
  amount: number;
  currency: string;
  dueDate: Date;
  status: 'outstanding' | 'paid' | 'overdue' | 'written_off';
  agingDays: number;
}

export class InvoiceJournalService {
  private journalService: JournalService;
  private accountService: AccountService;
  private journalConfig: JournalEntryConfig;

  constructor(private em: EntityManager) {
    this.journalService = new JournalService(em);
    this.accountService = new AccountService(em);
    
    // Default account configuration - in production, this would be configurable per organization
    this.journalConfig = {
      accountsReceivableAccountId: process.env.AR_ACCOUNT_ID || 'default-ar-account',
      revenueAccountId: process.env.REVENUE_ACCOUNT_ID || 'default-revenue-account',
      taxLiabilityAccountId: process.env.TAX_LIABILITY_ACCOUNT_ID || 'default-tax-account',
      discountAccountId: process.env.DISCOUNT_ACCOUNT_ID || 'default-discount-account',
      bankAccountId: process.env.BANK_ACCOUNT_ID || 'default-bank-account',
      unearnedRevenueAccountId: process.env.UNEARNED_REVENUE_ACCOUNT_ID || 'default-unearned-account'
    };
  }

  /**
   * Create journal entries when an invoice is created
   */
  async createInvoiceJournalEntries(invoiceId: string): Promise<{
    success: boolean;
    journalEntryIds: string[];
    error?: string;
  }> {
    try {
      const invoice = await this.em.findOne(Invoice, { id: invoiceId }, {
        populate: ['customer', 'organization', 'lineItems']
      });

      if (!invoice) {
        return {
          success: false,
          journalEntryIds: [],
          error: 'Invoice not found'
        };
      }

      const journalEntryIds: string[] = [];

      // Create main invoice journal entry
      const mainEntryId = await this.createMainInvoiceEntry(invoice);
      if (mainEntryId) {
        journalEntryIds.push(mainEntryId);
      }

      // Create tax liability entries if applicable
      if (invoice.taxAmount > 0) {
        const taxEntryId = await this.createTaxLiabilityEntry(invoice);
        if (taxEntryId) {
          journalEntryIds.push(taxEntryId);
        }
      }

      // Create discount entry if applicable
      if (invoice.discountAmount > 0) {
        const discountEntryId = await this.createDiscountEntry(invoice);
        if (discountEntryId) {
          journalEntryIds.push(discountEntryId);
        }
      }

      // Update accounts receivable
      await this.updateAccountsReceivable(invoice, 'add');

      logger.log(LogLevel.INFO, LogCategory.ACCOUNTING, 'Invoice journal entries created', undefined, undefined, {
        invoiceId,
        journalEntryIds,
        amount: invoice.total,
        currency: invoice.currency
      });

      return {
        success: true,
        journalEntryIds
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Failed to create invoice journal entries', undefined, error instanceof Error ? error : undefined, {
        invoiceId
      });

      return {
        success: false,
        journalEntryIds: [],
        error: error instanceof Error ? error.message : 'Journal entry creation failed'
      };
    }
  }

  /**
   * Create journal entries when a payment is received
   */
  async createPaymentJournalEntries(paymentId: string): Promise<{
    success: boolean;
    journalEntryIds: string[];
    error?: string;
  }> {
    try {
      const payment = await this.em.findOne(Payment, { id: paymentId }, {
        populate: ['invoice', 'customer', 'organization']
      });

      if (!payment) {
        return {
          success: false,
          journalEntryIds: [],
          error: 'Payment not found'
        };
      }

      if (payment.status !== PaymentStatus.COMPLETED) {
        return {
          success: false,
          journalEntryIds: [],
          error: 'Payment is not completed'
        };
      }

      const journalEntryIds: string[] = [];

      // Create payment received journal entry
      const paymentEntryId = await this.createPaymentReceivedEntry(payment);
      if (paymentEntryId) {
        journalEntryIds.push(paymentEntryId);
      }

      // Create processor fee entry if applicable
      if (payment.processorFee && payment.processorFee > 0) {
        const feeEntryId = await this.createProcessorFeeEntry(payment);
        if (feeEntryId) {
          journalEntryIds.push(feeEntryId);
        }
      }

      // Update accounts receivable
      if (payment.invoice) {
        await this.updateAccountsReceivableForPayment(payment);
      }

      logger.log(LogLevel.INFO, LogCategory.ACCOUNTING, 'Payment journal entries created', undefined, undefined, {
        paymentId,
        journalEntryIds,
        amount: payment.amount,
        currency: payment.currency
      });

      return {
        success: true,
        journalEntryIds
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Failed to create payment journal entries', undefined, error instanceof Error ? error : undefined, {
        paymentId
      });

      return {
        success: false,
        journalEntryIds: [],
        error: error instanceof Error ? error.message : 'Payment journal entry creation failed'
      };
    }
  }

  /**
   * Create journal entries for payment refunds
   */
  async createRefundJournalEntries(paymentId: string, refundAmount: number, reason?: string): Promise<{
    success: boolean;
    journalEntryIds: string[];
    error?: string;
  }> {
    try {
      const payment = await this.em.findOne(Payment, { id: paymentId }, {
        populate: ['invoice', 'customer', 'organization']
      });

      if (!payment) {
        return {
          success: false,
          journalEntryIds: [],
          error: 'Payment not found'
        };
      }

      const journalEntryIds: string[] = [];

      // Create refund journal entry
      const refundEntryId = await this.createRefundEntry(payment, refundAmount, reason);
      if (refundEntryId) {
        journalEntryIds.push(refundEntryId);
      }

      // Update accounts receivable if refund affects invoice balance
      if (payment.invoice) {
        await this.updateAccountsReceivableForRefund(payment, refundAmount);
      }

      logger.log(LogLevel.INFO, LogCategory.ACCOUNTING, 'Refund journal entries created', undefined, undefined, {
        paymentId,
        refundAmount,
        journalEntryIds,
        reason
      });

      return {
        success: true,
        journalEntryIds
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Failed to create refund journal entries', undefined, error instanceof Error ? error : undefined, {
        paymentId,
        refundAmount
      });

      return {
        success: false,
        journalEntryIds: [],
        error: error instanceof Error ? error.message : 'Refund journal entry creation failed'
      };
    }
  }

  /**
   * Get accounts receivable aging report
   */
  async getAccountsReceivableAging(organizationId: string): Promise<{
    current: AccountsReceivableEntry[];
    days30: AccountsReceivableEntry[];
    days60: AccountsReceivableEntry[];
    days90: AccountsReceivableEntry[];
    over90: AccountsReceivableEntry[];
    totals: {
      current: number;
      days30: number;
      days60: number;
      days90: number;
      over90: number;
      total: number;
    };
  }> {
    try {
      // Get all outstanding invoices
      const outstandingInvoices = await this.em.find(Invoice, {
        organization: organizationId,
        status: { $in: ['SENT', 'PARTIALLY_PAID'] }
      }, {
        populate: ['customer']
      });

      const today = new Date();
      const aging = {
        current: [] as AccountsReceivableEntry[],
        days30: [] as AccountsReceivableEntry[],
        days60: [] as AccountsReceivableEntry[],
        days90: [] as AccountsReceivableEntry[],
        over90: [] as AccountsReceivableEntry[],
        totals: {
          current: 0,
          days30: 0,
          days60: 0,
          days90: 0,
          over90: 0,
          total: 0
        }
      };

      for (const invoice of outstandingInvoices) {
        // Calculate aging days
        const agingDays = Math.floor((today.getTime() - invoice.dueDate.getTime()) / (1000 * 60 * 60 * 24));
        
        // Calculate outstanding amount (total - payments received)
        const payments = await this.em.find(Payment, {
          invoice: invoice.id,
          status: PaymentStatus.COMPLETED
        });
        
        const paidAmount = payments.reduce((sum, p) => sum + p.amount, 0);
        const outstandingAmount = invoice.total - paidAmount;

        if (outstandingAmount <= 0) continue; // Skip fully paid invoices

        const entry: AccountsReceivableEntry = {
          customerId: invoice.customer.id,
          invoiceId: invoice.id,
          amount: outstandingAmount,
          currency: invoice.currency,
          dueDate: invoice.dueDate,
          status: agingDays > 0 ? 'overdue' : 'outstanding',
          agingDays: Math.max(0, agingDays)
        };

        // Categorize by aging
        if (agingDays <= 0) {
          aging.current.push(entry);
          aging.totals.current += outstandingAmount;
        } else if (agingDays <= 30) {
          aging.days30.push(entry);
          aging.totals.days30 += outstandingAmount;
        } else if (agingDays <= 60) {
          aging.days60.push(entry);
          aging.totals.days60 += outstandingAmount;
        } else if (agingDays <= 90) {
          aging.days90.push(entry);
          aging.totals.days90 += outstandingAmount;
        } else {
          aging.over90.push(entry);
          aging.totals.over90 += outstandingAmount;
        }
      }

      aging.totals.total = aging.totals.current + aging.totals.days30 + 
                          aging.totals.days60 + aging.totals.days90 + aging.totals.over90;

      return aging;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Failed to generate AR aging report', undefined, error instanceof Error ? error : undefined, {
        organizationId
      });
      throw error;
    }
  }

  /**
   * Get tax liability summary
   */
  async getTaxLiabilitySummary(organizationId: string, startDate: Date, endDate: Date): Promise<{
    taxEntries: TaxLiabilityEntry[];
    summary: {
      totalTaxableAmount: number;
      totalTaxAmount: number;
      byTaxType: Record<string, { taxableAmount: number; taxAmount: number; rate: number }>;
      byJurisdiction: Record<string, { taxableAmount: number; taxAmount: number }>;
    };
  }> {
    try {
      // Get all invoices with tax in the date range
      const invoicesWithTax = await this.em.find(Invoice, {
        organization: organizationId,
        createdAt: { $gte: startDate, $lte: endDate },
        taxAmount: { $gt: 0 }
      });

      const taxEntries: TaxLiabilityEntry[] = [];
      const summary = {
        totalTaxableAmount: 0,
        totalTaxAmount: 0,
        byTaxType: {} as Record<string, { taxableAmount: number; taxAmount: number; rate: number }>,
        byJurisdiction: {} as Record<string, { taxableAmount: number; taxAmount: number }>
      };

      for (const invoice of invoicesWithTax) {
        // Extract tax information from invoice metadata
        const taxInfo = invoice.metadata?.taxInfo || {
          taxType: 'sales_tax',
          taxRate: invoice.taxRate || 0,
          jurisdiction: 'default'
        };

        const taxableAmount = invoice.subtotal;
        const taxAmount = invoice.taxAmount;

        const entry: TaxLiabilityEntry = {
          invoiceId: invoice.id,
          taxType: taxInfo.taxType,
          taxRate: taxInfo.taxRate,
          taxableAmount,
          taxAmount,
          taxAccountId: this.journalConfig.taxLiabilityAccountId,
          jurisdiction: taxInfo.jurisdiction
        };

        taxEntries.push(entry);

        // Update summary
        summary.totalTaxableAmount += taxableAmount;
        summary.totalTaxAmount += taxAmount;

        // By tax type
        if (!summary.byTaxType[taxInfo.taxType]) {
          summary.byTaxType[taxInfo.taxType] = {
            taxableAmount: 0,
            taxAmount: 0,
            rate: taxInfo.taxRate
          };
        }
        summary.byTaxType[taxInfo.taxType].taxableAmount += taxableAmount;
        summary.byTaxType[taxInfo.taxType].taxAmount += taxAmount;

        // By jurisdiction
        if (!summary.byJurisdiction[taxInfo.jurisdiction]) {
          summary.byJurisdiction[taxInfo.jurisdiction] = {
            taxableAmount: 0,
            taxAmount: 0
          };
        }
        summary.byJurisdiction[taxInfo.jurisdiction].taxableAmount += taxableAmount;
        summary.byJurisdiction[taxInfo.jurisdiction].taxAmount += taxAmount;
      }

      return {
        taxEntries,
        summary
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Failed to generate tax liability summary', undefined, error instanceof Error ? error : undefined, {
        organizationId,
        startDate,
        endDate
      });
      throw error;
    }
  }

  // Private helper methods
  private async createMainInvoiceEntry(invoice: Invoice): Promise<string | null> {
    try {
      const journalEntry = await this.journalService.createJournalEntry({
        organizationId: invoice.organization.id,
        description: `Invoice ${invoice.invoiceNumber} - ${invoice.customer.contactName}`,
        reference: invoice.invoiceNumber,
        date: invoice.createdAt,
        entries: [
          {
            accountId: this.journalConfig.accountsReceivableAccountId,
            debit: invoice.total,
            credit: 0,
            description: `AR - Invoice ${invoice.invoiceNumber}`
          },
          {
            accountId: this.journalConfig.revenueAccountId,
            debit: 0,
            credit: invoice.subtotal,
            description: `Revenue - Invoice ${invoice.invoiceNumber}`
          }
        ],
        metadata: {
          invoiceId: invoice.id,
          customerId: invoice.customer.id,
          entryType: 'invoice_creation'
        }
      });

      return journalEntry.id;
    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Failed to create main invoice journal entry', undefined, error instanceof Error ? error : undefined);
      return null;
    }
  }

  private async createTaxLiabilityEntry(invoice: Invoice): Promise<string | null> {
    try {
      const journalEntry = await this.journalService.createJournalEntry({
        organizationId: invoice.organization.id,
        description: `Tax Liability - Invoice ${invoice.invoiceNumber}`,
        reference: invoice.invoiceNumber,
        date: invoice.createdAt,
        entries: [
          {
            accountId: this.journalConfig.taxLiabilityAccountId,
            debit: 0,
            credit: invoice.taxAmount,
            description: `Tax Liability - Invoice ${invoice.invoiceNumber}`
          }
        ],
        metadata: {
          invoiceId: invoice.id,
          entryType: 'tax_liability',
          taxAmount: invoice.taxAmount,
          taxRate: invoice.taxRate
        }
      });

      return journalEntry.id;
    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Failed to create tax liability journal entry', undefined, error instanceof Error ? error : undefined);
      return null;
    }
  }

  private async createDiscountEntry(invoice: Invoice): Promise<string | null> {
    try {
      const journalEntry = await this.journalService.createJournalEntry({
        organizationId: invoice.organization.id,
        description: `Discount - Invoice ${invoice.invoiceNumber}`,
        reference: invoice.invoiceNumber,
        date: invoice.createdAt,
        entries: [
          {
            accountId: this.journalConfig.discountAccountId,
            debit: invoice.discountAmount,
            credit: 0,
            description: `Discount - Invoice ${invoice.invoiceNumber}`
          }
        ],
        metadata: {
          invoiceId: invoice.id,
          entryType: 'discount',
          discountAmount: invoice.discountAmount
        }
      });

      return journalEntry.id;
    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Failed to create discount journal entry', undefined, error instanceof Error ? error : undefined);
      return null;
    }
  }

  private async createPaymentReceivedEntry(payment: Payment): Promise<string | null> {
    try {
      const journalEntry = await this.journalService.createJournalEntry({
        organizationId: payment.organization.id,
        description: `Payment Received - ${payment.invoice?.invoiceNumber || 'Direct Payment'}`,
        reference: payment.processorTransactionId || payment.id,
        date: payment.processedAt || payment.createdAt,
        entries: [
          {
            accountId: this.journalConfig.bankAccountId,
            debit: payment.netAmount || payment.amount,
            credit: 0,
            description: `Payment Received - ${payment.paymentProcessor}`
          },
          {
            accountId: this.journalConfig.accountsReceivableAccountId,
            debit: 0,
            credit: payment.amount,
            description: `AR Payment - ${payment.invoice?.invoiceNumber || 'Direct'}`
          }
        ],
        metadata: {
          paymentId: payment.id,
          invoiceId: payment.invoice?.id,
          entryType: 'payment_received',
          paymentProcessor: payment.paymentProcessor
        }
      });

      return journalEntry.id;
    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Failed to create payment received journal entry', undefined, error instanceof Error ? error : undefined);
      return null;
    }
  }

  private async createProcessorFeeEntry(payment: Payment): Promise<string | null> {
    try {
      if (!payment.processorFee || payment.processorFee <= 0) {
        return null;
      }

      const journalEntry = await this.journalService.createJournalEntry({
        organizationId: payment.organization.id,
        description: `Payment Processing Fee - ${payment.paymentProcessor}`,
        reference: payment.processorTransactionId || payment.id,
        date: payment.processedAt || payment.createdAt,
        entries: [
          {
            accountId: 'payment-processing-expense-account', // This should be configurable
            debit: payment.processorFee,
            credit: 0,
            description: `Processing Fee - ${payment.paymentProcessor}`
          }
        ],
        metadata: {
          paymentId: payment.id,
          entryType: 'processor_fee',
          paymentProcessor: payment.paymentProcessor,
          feeAmount: payment.processorFee
        }
      });

      return journalEntry.id;
    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Failed to create processor fee journal entry', undefined, error instanceof Error ? error : undefined);
      return null;
    }
  }

  private async createRefundEntry(payment: Payment, refundAmount: number, reason?: string): Promise<string | null> {
    try {
      const journalEntry = await this.journalService.createJournalEntry({
        organizationId: payment.organization.id,
        description: `Payment Refund - ${payment.invoice?.invoiceNumber || 'Direct Payment'}`,
        reference: payment.processorTransactionId || payment.id,
        date: new Date(),
        entries: [
          {
            accountId: this.journalConfig.accountsReceivableAccountId,
            debit: refundAmount,
            credit: 0,
            description: `AR Refund - ${payment.invoice?.invoiceNumber || 'Direct'}`
          },
          {
            accountId: this.journalConfig.bankAccountId,
            debit: 0,
            credit: refundAmount,
            description: `Refund Paid - ${payment.paymentProcessor}`
          }
        ],
        metadata: {
          paymentId: payment.id,
          invoiceId: payment.invoice?.id,
          entryType: 'payment_refund',
          refundAmount,
          reason
        }
      });

      return journalEntry.id;
    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Failed to create refund journal entry', undefined, error instanceof Error ? error : undefined);
      return null;
    }
  }

  private async updateAccountsReceivable(invoice: Invoice, operation: 'add' | 'remove'): Promise<void> {
    // This would update a separate AR tracking table in a real implementation
    logger.log(LogLevel.DEBUG, LogCategory.ACCOUNTING, 'Accounts receivable updated', undefined, undefined, {
      invoiceId: invoice.id,
      operation,
      amount: invoice.total
    });
  }

  private async updateAccountsReceivableForPayment(payment: Payment): Promise<void> {
    // This would update AR tracking for payment received
    logger.log(LogLevel.DEBUG, LogCategory.ACCOUNTING, 'AR updated for payment', undefined, undefined, {
      paymentId: payment.id,
      invoiceId: payment.invoice?.id,
      amount: payment.amount
    });
  }

  private async updateAccountsReceivableForRefund(payment: Payment, refundAmount: number): Promise<void> {
    // This would update AR tracking for refund
    logger.log(LogLevel.DEBUG, LogCategory.ACCOUNTING, 'AR updated for refund', undefined, undefined, {
      paymentId: payment.id,
      invoiceId: payment.invoice?.id,
      refundAmount
    });
  }
}