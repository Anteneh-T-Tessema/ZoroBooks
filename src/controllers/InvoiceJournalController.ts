import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { InvoiceJournalService } from '../services/InvoiceJournalService';
import { validationResult } from 'express-validator';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export class InvoiceJournalController {
  private invoiceJournalService: InvoiceJournalService;

  constructor(private em: EntityManager) {
    this.invoiceJournalService = new InvoiceJournalService(em);
  }

  /**
   * Create journal entries for an invoice
   * POST /api/accounting/journal/invoice/:invoiceId
   */
  async createInvoiceJournalEntries(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { invoiceId } = req.params;

      const result = await this.invoiceJournalService.createInvoiceJournalEntries(invoiceId);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      res.json({
        success: true,
        data: {
          journalEntryIds: result.journalEntryIds,
          entriesCreated: result.journalEntryIds.length
        },
        message: 'Invoice journal entries created successfully'
      });

      logger.log(LogLevel.INFO, LogCategory.ACCOUNTING, 'Invoice journal entries created via API', undefined, undefined, {
        invoiceId,
        entriesCreated: result.journalEntryIds.length
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Invoice journal entry creation failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Create journal entries for a payment
   * POST /api/accounting/journal/payment/:paymentId
   */
  async createPaymentJournalEntries(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { paymentId } = req.params;

      const result = await this.invoiceJournalService.createPaymentJournalEntries(paymentId);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      res.json({
        success: true,
        data: {
          journalEntryIds: result.journalEntryIds,
          entriesCreated: result.journalEntryIds.length
        },
        message: 'Payment journal entries created successfully'
      });

      logger.log(LogLevel.INFO, LogCategory.ACCOUNTING, 'Payment journal entries created via API', undefined, undefined, {
        paymentId,
        entriesCreated: result.journalEntryIds.length
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Payment journal entry creation failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Create journal entries for a refund
   * POST /api/accounting/journal/refund/:paymentId
   */
  async createRefundJournalEntries(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { paymentId } = req.params;
      const { refundAmount, reason } = req.body;

      const result = await this.invoiceJournalService.createRefundJournalEntries(
        paymentId,
        refundAmount,
        reason
      );

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      res.json({
        success: true,
        data: {
          journalEntryIds: result.journalEntryIds,
          entriesCreated: result.journalEntryIds.length
        },
        message: 'Refund journal entries created successfully'
      });

      logger.log(LogLevel.INFO, LogCategory.ACCOUNTING, 'Refund journal entries created via API', undefined, undefined, {
        paymentId,
        refundAmount,
        entriesCreated: result.journalEntryIds.length
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Refund journal entry creation failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get accounts receivable aging report
   * GET /api/accounting/journal/ar-aging/:organizationId
   */
  async getAccountsReceivableAging(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { organizationId } = req.params;

      const aging = await this.invoiceJournalService.getAccountsReceivableAging(organizationId);

      res.json({
        success: true,
        data: {
          aging: {
            current: {
              entries: aging.current,
              total: aging.totals.current,
              count: aging.current.length
            },
            days30: {
              entries: aging.days30,
              total: aging.totals.days30,
              count: aging.days30.length
            },
            days60: {
              entries: aging.days60,
              total: aging.totals.days60,
              count: aging.days60.length
            },
            days90: {
              entries: aging.days90,
              total: aging.totals.days90,
              count: aging.days90.length
            },
            over90: {
              entries: aging.over90,
              total: aging.totals.over90,
              count: aging.over90.length
            }
          },
          summary: {
            totalOutstanding: aging.totals.total,
            totalInvoices: aging.current.length + aging.days30.length + 
                          aging.days60.length + aging.days90.length + aging.over90.length,
            overdueAmount: aging.totals.days30 + aging.totals.days60 + 
                          aging.totals.days90 + aging.totals.over90,
            overduePercentage: aging.totals.total > 0 
              ? Math.round(((aging.totals.days30 + aging.totals.days60 + 
                           aging.totals.days90 + aging.totals.over90) / aging.totals.total) * 100)
              : 0
          }
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'AR aging report generation failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get tax liability summary
   * GET /api/accounting/journal/tax-liability/:organizationId
   */
  async getTaxLiabilitySummary(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { organizationId } = req.params;
      const { startDate, endDate } = req.query;

      const start = startDate ? new Date(startDate as string) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const end = endDate ? new Date(endDate as string) : new Date();

      const taxSummary = await this.invoiceJournalService.getTaxLiabilitySummary(
        organizationId,
        start,
        end
      );

      res.json({
        success: true,
        data: {
          period: {
            startDate: start.toISOString(),
            endDate: end.toISOString()
          },
          summary: taxSummary.summary,
          entries: taxSummary.taxEntries,
          entriesCount: taxSummary.taxEntries.length
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Tax liability summary generation failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get journal entry summary for invoicing
   * GET /api/accounting/journal/summary/:organizationId
   */
  async getJournalEntrySummary(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { organizationId } = req.params;
      const { startDate, endDate } = req.query;

      const start = startDate ? new Date(startDate as string) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const end = endDate ? new Date(endDate as string) : new Date();

      // Get journal entries related to invoicing
      const journalEntries = await this.em.createQueryBuilder('JournalEntry', 'je')
        .select(['je.id', 'je.description', 'je.amount', 'je.date', 'je.metadata'])
        .where('je.organization = ?', [organizationId])
        .andWhere('je.date >= ? AND je.date <= ?', [start, end])
        .andWhere('JSON_EXTRACT(je.metadata, \"$.entryType\") IN (?)', [
          ['invoice_creation', 'payment_received', 'payment_refund', 'tax_liability']
        ])
        .getResult();

      // Categorize entries
      const summary = {
        invoiceEntries: journalEntries.filter((je: any) => je.metadata?.entryType === 'invoice_creation'),
        paymentEntries: journalEntries.filter((je: any) => je.metadata?.entryType === 'payment_received'),
        refundEntries: journalEntries.filter((je: any) => je.metadata?.entryType === 'payment_refund'),
        taxEntries: journalEntries.filter((je: any) => je.metadata?.entryType === 'tax_liability'),
        totals: {
          invoiceAmount: 0,
          paymentAmount: 0,
          refundAmount: 0,
          taxAmount: 0
        }
      };

      // Calculate totals
      summary.totals.invoiceAmount = summary.invoiceEntries.reduce((sum: number, entry: any) => sum + (entry.amount || 0), 0);
      summary.totals.paymentAmount = summary.paymentEntries.reduce((sum: number, entry: any) => sum + (entry.amount || 0), 0);
      summary.totals.refundAmount = summary.refundEntries.reduce((sum: number, entry: any) => sum + (entry.amount || 0), 0);
      summary.totals.taxAmount = summary.taxEntries.reduce((sum: number, entry: any) => sum + (entry.amount || 0), 0);

      res.json({
        success: true,
        data: {
          period: {
            startDate: start.toISOString(),
            endDate: end.toISOString()
          },
          summary: {
            totalEntries: journalEntries.length,
            invoiceEntries: summary.invoiceEntries.length,
            paymentEntries: summary.paymentEntries.length,
            refundEntries: summary.refundEntries.length,
            taxEntries: summary.taxEntries.length
          },
          totals: summary.totals,
          entries: {
            invoices: summary.invoiceEntries.slice(0, 10), // Limit to recent 10
            payments: summary.paymentEntries.slice(0, 10),
            refunds: summary.refundEntries.slice(0, 10),
            taxes: summary.taxEntries.slice(0, 10)
          }
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Journal entry summary generation failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }
}