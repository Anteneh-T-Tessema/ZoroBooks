import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { PaymentProcessingService } from '../services/PaymentProcessingService';
import { PaymentStatus } from '../models/Payment';
import { validationResult } from 'express-validator';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export class PaymentProcessingController {
  private paymentProcessingService: PaymentProcessingService;

  constructor(private em: EntityManager) {
    this.paymentProcessingService = new PaymentProcessingService(em);
  }

  /**
   * Process payment with retry logic
   * POST /api/payments/processing/process
   */
  async processPaymentWithRetry(req: Request, res: Response): Promise<void> {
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

      const { customerId, amount, currency, invoiceId, paymentMethodToken, gateway } = req.body;

      const result = await this.paymentProcessingService.processPaymentWithRetry(
        customerId,
        amount,
        currency,
        invoiceId,
        paymentMethodToken,
        gateway
      );

      const statusCode = result.success ? 200 : 400;
      
      res.status(statusCode).json({
        success: result.success,
        data: {
          paymentId: result.payment?.id,
          status: result.status,
          retryAttempt: result.retryAttempt,
          nextRetryAt: result.nextRetryAt,
          requiresAction: result.requiresAction,
          actionUrl: result.actionUrl
        },
        message: result.error
      });

      logger.log(LogLevel.INFO, LogCategory.PAYMENT, 'Payment processing with retry completed', undefined, undefined, {
        customerId,
        amount,
        currency,
        success: result.success,
        status: result.status
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.PAYMENT, 'Payment processing with retry failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Process partial payment
   * POST /api/payments/processing/partial
   */
  async processPartialPayment(req: Request, res: Response): Promise<void> {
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

      const { invoiceId, amount, customerId, paymentMethodToken, gateway } = req.body;

      const result = await this.paymentProcessingService.processPartialPayment(
        invoiceId,
        amount,
        customerId,
        paymentMethodToken,
        gateway
      );

      const statusCode = result.success ? 200 : 400;
      
      res.status(statusCode).json({
        success: result.success,
        data: {
          paymentId: result.payment?.id,
          status: result.status,
          retryAttempt: result.retryAttempt,
          nextRetryAt: result.nextRetryAt,
          requiresAction: result.requiresAction,
          actionUrl: result.actionUrl
        },
        message: result.error
      });

      logger.log(LogLevel.INFO, LogCategory.PAYMENT, 'Partial payment processed', undefined, undefined, {
        invoiceId,
        amount,
        customerId,
        success: result.success,
        status: result.status
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.PAYMENT, 'Partial payment processing failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Retry failed payment
   * POST /api/payments/processing/retry/:paymentId
   */
  async retryFailedPayment(req: Request, res: Response): Promise<void> {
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

      const result = await this.paymentProcessingService.retryFailedPayment(paymentId);

      const statusCode = result.success ? 200 : 400;
      
      res.status(statusCode).json({
        success: result.success,
        data: {
          paymentId: result.payment?.id,
          status: result.status,
          retryAttempt: result.retryAttempt,
          nextRetryAt: result.nextRetryAt
        },
        message: result.error
      });

      logger.log(LogLevel.INFO, LogCategory.PAYMENT, 'Payment retry attempted', undefined, undefined, {
        paymentId,
        success: result.success,
        status: result.status,
        retryAttempt: result.retryAttempt
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.PAYMENT, 'Payment retry failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Update payment status
   * PUT /api/payments/processing/:paymentId/status
   */
  async updatePaymentStatus(req: Request, res: Response): Promise<void> {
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
      const { status, reason, metadata } = req.body;

      const result = await this.paymentProcessingService.updatePaymentStatus(
        paymentId,
        status as PaymentStatus,
        reason,
        metadata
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
        message: 'Payment status updated successfully'
      });

      logger.log(LogLevel.INFO, LogCategory.PAYMENT, 'Payment status updated via API', undefined, undefined, {
        paymentId,
        newStatus: status,
        reason
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.PAYMENT, 'Payment status update failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get payment processing statistics
   * GET /api/payments/processing/statistics/:organizationId
   */
  async getPaymentProcessingStatistics(req: Request, res: Response): Promise<void> {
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
      const { days = 30 } = req.query;

      const statistics = await this.paymentProcessingService.getPaymentProcessingStats(
        organizationId,
        Number(days)
      );

      res.json({
        success: true,
        data: {
          ...statistics,
          successRate: statistics.totalPayments > 0 
            ? Math.round((statistics.successfulPayments / statistics.totalPayments) * 100) 
            : 0,
          failureRate: statistics.totalPayments > 0 
            ? Math.round((statistics.failedPayments / statistics.totalPayments) * 100) 
            : 0
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.PAYMENT, 'Payment processing statistics failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get retry queue status
   * GET /api/payments/processing/retry-queue
   */
  async getRetryQueueStatus(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.query;

      // Get payments scheduled for retry
      const retryPayments = await this.em.createQueryBuilder('Payment', 'p')
        .select(['p.id', 'p.amount', 'p.currency', 'p.status', 'p.metadata', 'p.createdAt'])
        .where('p.organization = ?', [organizationId])
        .andWhere('p.status IN (?)', [['FAILED', 'PENDING']])
        .andWhere('JSON_EXTRACT(p.metadata, \"$.retryScheduled\") = true')
        .getResult();

      const queueStats = {
        totalInQueue: retryPayments.length,
        byStatus: retryPayments.reduce((acc: Record<string, number>, payment: any) => {
          acc[payment.status] = (acc[payment.status] || 0) + 1;
          return acc;
        }, {}),
        nextRetries: retryPayments
          .filter((p: any) => p.metadata?.nextRetryAt)
          .map((p: any) => ({
            paymentId: p.id,
            amount: p.amount,
            currency: p.currency,
            nextRetryAt: p.metadata.nextRetryAt,
            retryAttempts: p.metadata.retryAttempts?.length || 0
          }))
          .sort((a: any, b: any) => new Date(a.nextRetryAt).getTime() - new Date(b.nextRetryAt).getTime())
          .slice(0, 10) // Show next 10 retries
      };

      res.json({
        success: true,
        data: queueStats
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.PAYMENT, 'Retry queue status failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Process scheduled retries (for background job)
   * POST /api/payments/processing/process-retries
   */
  async processScheduledRetries(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, limit = 10 } = req.body;

      // Get payments due for retry
      const dueRetries = await this.em.createQueryBuilder('Payment', 'p')
        .select(['p.id'])
        .where('p.organization = ?', [organizationId])
        .andWhere('p.status IN (?)', [['FAILED', 'PENDING']])
        .andWhere('JSON_EXTRACT(p.metadata, \"$.retryScheduled\") = true')
        .andWhere('JSON_EXTRACT(p.metadata, \"$.nextRetryAt\") <= ?', [new Date().toISOString()])
        .limit(Number(limit))
        .getResult();

      const results = [];
      
      for (const payment of dueRetries) {
        try {
          const result = await this.paymentProcessingService.retryFailedPayment(payment.id);
          results.push({
            paymentId: payment.id,
            success: result.success,
            status: result.status,
            error: result.error
          });
        } catch (error) {
          results.push({
            paymentId: payment.id,
            success: false,
            error: error instanceof Error ? error.message : 'Retry failed'
          });
        }
      }

      const successCount = results.filter(r => r.success).length;
      const failureCount = results.length - successCount;

      res.json({
        success: true,
        data: {
          processed: results.length,
          successful: successCount,
          failed: failureCount,
          results
        }
      });

      logger.log(LogLevel.INFO, LogCategory.PAYMENT, 'Scheduled retries processed', undefined, undefined, {
        organizationId,
        processed: results.length,
        successful: successCount,
        failed: failureCount
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.PAYMENT, 'Scheduled retry processing failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }
}