import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { 
  AutomatedBillingService,
  BillingJobStatus,
  DunningStatus,
  FailureType
} from '../services/AutomatedBillingService';
import { validationResult } from 'express-validator';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export class AutomatedBillingController {
  private automatedBillingService: AutomatedBillingService;

  constructor(private em: EntityManager) {
    this.automatedBillingService = new AutomatedBillingService(em);
  }

  /**
   * Process billing jobs manually
   * POST /api/automated-billing/process
   */
  async processBillingJobs(req: Request, res: Response): Promise<void> {
    try {
      await this.automatedBillingService.processBillingJobs();

      res.json({
        success: true,
        message: 'Billing jobs processed successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Process billing jobs API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Generate recurring invoice manually
   * POST /api/automated-billing/generate-invoice/:recurringInvoiceId
   */
  async generateRecurringInvoice(req: Request, res: Response): Promise<void> {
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

      const result = await this.automatedBillingService.generateRecurringInvoice(recurringInvoiceId);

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
          invoiceId: result.invoiceId,
          amount: result.amount
        },
        message: 'Recurring invoice generated successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Generate recurring invoice API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Process automatic payment manually
   * POST /api/automated-billing/process-payment/:invoiceId
   */
  async processAutomaticPayment(req: Request, res: Response): Promise<void> {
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

      const result = await this.automatedBillingService.processAutomaticPayment(invoiceId);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error,
          data: {
            requiresAction: result.requiresAction,
            actionType: result.actionType
          }
        });
        return;
      }

      res.json({
        success: true,
        data: {
          paymentId: result.paymentId,
          amount: result.amount
        },
        message: 'Automatic payment processed successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Process automatic payment API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Handle payment failure manually
   * POST /api/automated-billing/handle-failure/:invoiceId
   */
  async handlePaymentFailure(req: Request, res: Response): Promise<void> {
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
      const { failureReason, failureCode } = req.body;

      await this.automatedBillingService.handlePaymentFailure(
        invoiceId,
        failureReason,
        failureCode
      );

      res.json({
        success: true,
        message: 'Payment failure handled successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Handle payment failure API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Start dunning process manually
   * POST /api/automated-billing/start-dunning/:invoiceId
   */
  async startDunningProcess(req: Request, res: Response): Promise<void> {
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

      const result = await this.automatedBillingService.startDunningProcess(invoiceId);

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
          dunningProcessId: result.dunningProcessId
        },
        message: 'Dunning process started successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Start dunning process API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get billing metrics
   * GET /api/automated-billing/metrics/:organizationId
   */
  async getBillingMetrics(req: Request, res: Response): Promise<void> {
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

      const metrics = await this.automatedBillingService.getBillingMetrics(
        organizationId,
        start,
        end
      );

      res.json({
        success: true,
        data: {
          metrics,
          period: {
            startDate: start.toISOString(),
            endDate: end.toISOString(),
            days: Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))
          }
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get billing metrics API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get billing job statuses
   * GET /api/automated-billing/job-statuses
   */
  async getBillingJobStatuses(req: Request, res: Response): Promise<void> {
    try {
      const statuses = Object.values(BillingJobStatus).map(status => ({
        value: status,
        label: this.getJobStatusLabel(status),
        description: this.getJobStatusDescription(status)
      }));

      res.json({
        success: true,
        data: statuses
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get billing job statuses API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get dunning statuses
   * GET /api/automated-billing/dunning-statuses
   */
  async getDunningStatuses(req: Request, res: Response): Promise<void> {
    try {
      const statuses = Object.values(DunningStatus).map(status => ({
        value: status,
        label: this.getDunningStatusLabel(status),
        description: this.getDunningStatusDescription(status)
      }));

      res.json({
        success: true,
        data: statuses
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get dunning statuses API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get failure types
   * GET /api/automated-billing/failure-types
   */
  async getFailureTypes(req: Request, res: Response): Promise<void> {
    try {
      const failureTypes = Object.values(FailureType).map(type => ({
        value: type,
        label: this.getFailureTypeLabel(type),
        description: this.getFailureTypeDescription(type),
        isRetryable: this.isRetryableFailureType(type)
      }));

      res.json({
        success: true,
        data: failureTypes
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get failure types API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get billing health status
   * GET /api/automated-billing/health
   */
  async getBillingHealth(req: Request, res: Response): Promise<void> {
    try {
      // Mock health check - in production, this would check various system components
      const health = {
        status: 'healthy',
        timestamp: new Date().toISOString(),
        components: {
          billingProcessor: {
            status: 'healthy',
            lastProcessed: new Date().toISOString(),
            queueSize: 0
          },
          paymentProcessor: {
            status: 'healthy',
            lastTransaction: new Date().toISOString(),
            successRate: 95.5
          },
          dunningProcessor: {
            status: 'healthy',
            activeProcesses: 0,
            lastAction: new Date().toISOString()
          },
          database: {
            status: 'healthy',
            connectionPool: 'available',
            responseTime: '< 50ms'
          }
        },
        metrics: {
          uptime: '99.9%',
          averageResponseTime: '120ms',
          errorRate: '0.1%'
        }
      };

      res.json({
        success: true,
        data: health
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get billing health API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  // Private helper methods
  private getJobStatusLabel(status: BillingJobStatus): string {
    const labels = {
      [BillingJobStatus.PENDING]: 'Pending',
      [BillingJobStatus.PROCESSING]: 'Processing',
      [BillingJobStatus.COMPLETED]: 'Completed',
      [BillingJobStatus.FAILED]: 'Failed',
      [BillingJobStatus.RETRYING]: 'Retrying',
      [BillingJobStatus.CANCELLED]: 'Cancelled'
    };
    return labels[status] || status;
  }

  private getJobStatusDescription(status: BillingJobStatus): string {
    const descriptions = {
      [BillingJobStatus.PENDING]: 'Job is waiting to be processed',
      [BillingJobStatus.PROCESSING]: 'Job is currently being processed',
      [BillingJobStatus.COMPLETED]: 'Job completed successfully',
      [BillingJobStatus.FAILED]: 'Job failed and will not be retried',
      [BillingJobStatus.RETRYING]: 'Job failed but will be retried',
      [BillingJobStatus.CANCELLED]: 'Job was cancelled before completion'
    };
    return descriptions[status] || 'Unknown status';
  }

  private getDunningStatusLabel(status: DunningStatus): string {
    const labels = {
      [DunningStatus.ACTIVE]: 'Active',
      [DunningStatus.PAUSED]: 'Paused',
      [DunningStatus.COMPLETED]: 'Completed',
      [DunningStatus.CANCELLED]: 'Cancelled',
      [DunningStatus.FAILED]: 'Failed'
    };
    return labels[status] || status;
  }

  private getDunningStatusDescription(status: DunningStatus): string {
    const descriptions = {
      [DunningStatus.ACTIVE]: 'Dunning process is actively running',
      [DunningStatus.PAUSED]: 'Dunning process is temporarily paused',
      [DunningStatus.COMPLETED]: 'Dunning process completed successfully',
      [DunningStatus.CANCELLED]: 'Dunning process was cancelled',
      [DunningStatus.FAILED]: 'Dunning process failed'
    };
    return descriptions[status] || 'Unknown status';
  }

  private getFailureTypeLabel(type: FailureType): string {
    const labels = {
      [FailureType.PAYMENT_DECLINED]: 'Payment Declined',
      [FailureType.PAYMENT_METHOD_EXPIRED]: 'Payment Method Expired',
      [FailureType.INSUFFICIENT_FUNDS]: 'Insufficient Funds',
      [FailureType.CUSTOMER_CANCELLED]: 'Customer Cancelled',
      [FailureType.TECHNICAL_ERROR]: 'Technical Error',
      [FailureType.FRAUD_DETECTED]: 'Fraud Detected',
      [FailureType.ACCOUNT_SUSPENDED]: 'Account Suspended'
    };
    return labels[type] || type;
  }

  private getFailureTypeDescription(type: FailureType): string {
    const descriptions = {
      [FailureType.PAYMENT_DECLINED]: 'Payment was declined by the payment processor',
      [FailureType.PAYMENT_METHOD_EXPIRED]: 'Customer payment method has expired',
      [FailureType.INSUFFICIENT_FUNDS]: 'Customer has insufficient funds',
      [FailureType.CUSTOMER_CANCELLED]: 'Customer cancelled their subscription',
      [FailureType.TECHNICAL_ERROR]: 'Technical error occurred during processing',
      [FailureType.FRAUD_DETECTED]: 'Fraudulent activity was detected',
      [FailureType.ACCOUNT_SUSPENDED]: 'Customer account is suspended'
    };
    return descriptions[type] || 'Unknown failure type';
  }

  private isRetryableFailureType(type: FailureType): boolean {
    const retryableTypes = [
      FailureType.TECHNICAL_ERROR,
      FailureType.INSUFFICIENT_FUNDS
    ];
    return retryableTypes.includes(type);
  }
}