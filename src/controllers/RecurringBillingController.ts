import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { 
  RecurringBillingService, 
  BillingSchedule, 
  InvoiceTemplate, 
  PricingConfiguration, 
  RecurringInvoiceSettings,
  RecurringInvoiceStatus,
  BillingFrequency
} from '../services/RecurringBillingService';
import { validationResult } from 'express-validator';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export class RecurringBillingController {
  private recurringBillingService: RecurringBillingService;

  constructor(private em: EntityManager) {
    this.recurringBillingService = new RecurringBillingService(em);
  }

  /**
   * Create recurring invoice configuration
   * POST /api/recurring-billing/invoices
   */
  async createRecurringInvoice(req: Request, res: Response): Promise<void> {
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

      const {
        customerId,
        organizationId,
        title,
        description,
        schedule,
        invoiceTemplate,
        pricing,
        settings,
        subscriptionId,
        templateId
      } = req.body;

      const result = await this.recurringBillingService.createRecurringInvoice(
        customerId,
        organizationId,
        {
          title,
          description,
          schedule: schedule as BillingSchedule,
          invoiceTemplate: invoiceTemplate as InvoiceTemplate,
          pricing: pricing as PricingConfiguration,
          settings: settings as RecurringInvoiceSettings,
          subscriptionId,
          templateId
        }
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
        data: result.recurringInvoice,
        message: 'Recurring invoice created successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Create recurring invoice API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Update recurring invoice configuration
   * PUT /api/recurring-billing/invoices/:recurringInvoiceId
   */
  async updateRecurringInvoice(req: Request, res: Response): Promise<void> {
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

      const { recurringInvoiceId } = req.params;
      const updates = req.body;

      const result = await this.recurringBillingService.updateRecurringInvoice(
        recurringInvoiceId,
        updates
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
        data: result.recurringInvoice,
        message: 'Recurring invoice updated successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Update recurring invoice API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get recurring invoice by ID
   * GET /api/recurring-billing/invoices/:recurringInvoiceId
   */
  async getRecurringInvoice(req: Request, res: Response): Promise<void> {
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

      const { recurringInvoiceId } = req.params;

      const recurringInvoice = await this.recurringBillingService.getRecurringInvoice(recurringInvoiceId);

      if (!recurringInvoice) {
        res.status(404).json({
          success: false,
          message: 'Recurring invoice not found'
        });
        return;
      }

      res.json({
        success: true,
        data: recurringInvoice
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get recurring invoice API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get customer's recurring invoices
   * GET /api/recurring-billing/customers/:customerId/invoices
   */
  async getCustomerRecurringInvoices(req: Request, res: Response): Promise<void> {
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

      const { customerId } = req.params;
      const { status, limit = 20, offset = 0 } = req.query;

      const result = await this.recurringBillingService.getCustomerRecurringInvoices(
        customerId,
        {
          status: status as RecurringInvoiceStatus,
          limit: Number(limit),
          offset: Number(offset)
        }
      );

      res.json({
        success: true,
        data: {
          recurringInvoices: result.recurringInvoices,
          pagination: {
            totalCount: result.totalCount,
            limit: Number(limit),
            offset: Number(offset),
            hasMore: result.totalCount > Number(offset) + Number(limit)
          }
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get customer recurring invoices API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Create subscription from recurring invoice
   * POST /api/recurring-billing/invoices/:recurringInvoiceId/subscription
   */
  async createSubscription(req: Request, res: Response): Promise<void> {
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

      const { recurringInvoiceId } = req.params;
      const { planId } = req.body;

      const result = await this.recurringBillingService.createSubscription(
        recurringInvoiceId,
        planId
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
        data: result.subscription,
        message: 'Subscription created successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Create subscription API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Preview next invoice
   * GET /api/recurring-billing/invoices/:recurringInvoiceId/preview
   */
  async previewNextInvoice(req: Request, res: Response): Promise<void> {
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

      const { recurringInvoiceId } = req.params;

      const preview = await this.recurringBillingService.previewNextInvoice(recurringInvoiceId);

      if (!preview) {
        res.status(404).json({
          success: false,
          message: 'Recurring invoice not found'
        });
        return;
      }

      res.json({
        success: true,
        data: preview
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Preview next invoice API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get billing history
   * GET /api/recurring-billing/invoices/:recurringInvoiceId/history
   */
  async getBillingHistory(req: Request, res: Response): Promise<void> {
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

      const { recurringInvoiceId } = req.params;
      const { limit = 50, offset = 0 } = req.query;

      const history = await this.recurringBillingService.getBillingHistory(
        recurringInvoiceId,
        {
          limit: Number(limit),
          offset: Number(offset)
        }
      );

      if (!history) {
        res.status(404).json({
          success: false,
          message: 'Recurring invoice not found'
        });
        return;
      }

      res.json({
        success: true,
        data: {
          ...history,
          pagination: {
            limit: Number(limit),
            offset: Number(offset),
            hasMore: history.totalCount > Number(offset) + Number(limit)
          }
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get billing history API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Pause recurring invoice
   * POST /api/recurring-billing/invoices/:recurringInvoiceId/pause
   */
  async pauseRecurringInvoice(req: Request, res: Response): Promise<void> {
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

      const { recurringInvoiceId } = req.params;
      const { reason } = req.body;

      const result = await this.recurringBillingService.pauseRecurringInvoice(
        recurringInvoiceId,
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
        message: 'Recurring invoice paused successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Pause recurring invoice API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Resume recurring invoice
   * POST /api/recurring-billing/invoices/:recurringInvoiceId/resume
   */
  async resumeRecurringInvoice(req: Request, res: Response): Promise<void> {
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

      const { recurringInvoiceId } = req.params;

      const result = await this.recurringBillingService.resumeRecurringInvoice(recurringInvoiceId);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      res.json({
        success: true,
        message: 'Recurring invoice resumed successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Resume recurring invoice API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get available billing frequencies
   * GET /api/recurring-billing/frequencies
   */
  async getBillingFrequencies(req: Request, res: Response): Promise<void> {
    try {
      const frequencies = Object.values(BillingFrequency).map(frequency => ({
        value: frequency,
        label: this.getFrequencyLabel(frequency),
        description: this.getFrequencyDescription(frequency)
      }));

      res.json({
        success: true,
        data: frequencies
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get billing frequencies API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Validate billing schedule
   * POST /api/recurring-billing/validate-schedule
   */
  async validateBillingSchedule(req: Request, res: Response): Promise<void> {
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

      const schedule: BillingSchedule = req.body;

      // Basic validation
      const validation = {
        isValid: true,
        errors: [] as string[],
        warnings: [] as string[],
        suggestions: [] as string[]
      };

      // Validate frequency
      if (!Object.values(BillingFrequency).includes(schedule.frequency)) {
        validation.isValid = false;
        validation.errors.push('Invalid billing frequency');
      }

      // Validate interval
      if (schedule.interval < 1 || schedule.interval > 12) {
        validation.isValid = false;
        validation.errors.push('Interval must be between 1 and 12');
      }

      // Validate start date
      if (schedule.startDate && new Date(schedule.startDate) < new Date()) {
        validation.warnings.push('Start date is in the past');
      }

      // Add suggestions
      if (schedule.frequency === BillingFrequency.MONTHLY && !schedule.dayOfMonth) {
        validation.suggestions.push('Consider specifying a day of month for monthly billing');
      }

      res.json({
        success: true,
        data: validation
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Validate billing schedule API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  // Private helper methods
  private getFrequencyLabel(frequency: BillingFrequency): string {
    const labels = {
      [BillingFrequency.DAILY]: 'Daily',
      [BillingFrequency.WEEKLY]: 'Weekly',
      [BillingFrequency.MONTHLY]: 'Monthly',
      [BillingFrequency.QUARTERLY]: 'Quarterly',
      [BillingFrequency.SEMI_ANNUALLY]: 'Semi-Annually',
      [BillingFrequency.ANNUALLY]: 'Annually',
      [BillingFrequency.CUSTOM]: 'Custom'
    };
    return labels[frequency] || frequency;
  }

  private getFrequencyDescription(frequency: BillingFrequency): string {
    const descriptions = {
      [BillingFrequency.DAILY]: 'Bill every day',
      [BillingFrequency.WEEKLY]: 'Bill every week',
      [BillingFrequency.MONTHLY]: 'Bill every month',
      [BillingFrequency.QUARTERLY]: 'Bill every 3 months',
      [BillingFrequency.SEMI_ANNUALLY]: 'Bill every 6 months',
      [BillingFrequency.ANNUALLY]: 'Bill every year',
      [BillingFrequency.CUSTOM]: 'Custom billing schedule'
    };
    return descriptions[frequency] || 'Custom billing frequency';
  }
}