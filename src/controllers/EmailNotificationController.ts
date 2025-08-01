import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { EmailNotificationService, EmailTemplateType, EmailTrackingData } from '../services/EmailNotificationService';
import { validationResult } from 'express-validator';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export class EmailNotificationController {
  private emailNotificationService: EmailNotificationService;

  constructor(private em: EntityManager) {
    this.emailNotificationService = new EmailNotificationService(em);
  }

  /**
   * Send invoice notification
   * POST /api/notifications/invoice/:invoiceId
   */
  async sendInvoiceNotification(req: Request, res: Response): Promise<void> {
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
      const { templateType, customVariables } = req.body;

      const result = await this.emailNotificationService.sendInvoiceNotification(
        invoiceId,
        templateType as EmailTemplateType,
        customVariables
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
          notificationId: result.notificationId
        },
        message: 'Invoice notification sent successfully'
      });

      logger.log(LogLevel.INFO, LogCategory.API, 'Invoice notification sent via API', undefined, undefined, {
        invoiceId,
        templateType,
        notificationId: result.notificationId
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Invoice notification API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Send payment notification
   * POST /api/notifications/payment/:paymentId
   */
  async sendPaymentNotification(req: Request, res: Response): Promise<void> {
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
      const { templateType, customVariables } = req.body;

      const result = await this.emailNotificationService.sendPaymentNotification(
        paymentId,
        templateType as EmailTemplateType,
        customVariables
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
          notificationId: result.notificationId
        },
        message: 'Payment notification sent successfully'
      });

      logger.log(LogLevel.INFO, LogCategory.API, 'Payment notification sent via API', undefined, undefined, {
        paymentId,
        templateType,
        notificationId: result.notificationId
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Payment notification API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Send custom notification
   * POST /api/notifications/custom
   */
  async sendCustomNotification(req: Request, res: Response): Promise<void> {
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

      const { recipientEmail, recipientName, templateId, variables, organizationId } = req.body;

      const result = await this.emailNotificationService.sendCustomNotification(
        recipientEmail,
        recipientName,
        templateId,
        variables,
        organizationId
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
          notificationId: result.notificationId
        },
        message: 'Custom notification sent successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Custom notification API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Track email event
   * POST /api/notifications/track
   */
  async trackEmailEvent(req: Request, res: Response): Promise<void> {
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

      const trackingData: EmailTrackingData = {
        ...req.body,
        timestamp: new Date(),
        userAgent: req.get('User-Agent'),
        ipAddress: req.ip
      };

      const result = await this.emailNotificationService.trackEmailEvent(trackingData);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      res.json({
        success: true,
        message: 'Email event tracked successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Email tracking API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get notification status
   * GET /api/notifications/:notificationId/status
   */
  async getNotificationStatus(req: Request, res: Response): Promise<void> {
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

      const { notificationId } = req.params;

      const result = await this.emailNotificationService.getNotificationStatus(notificationId);

      if (!result.success) {
        res.status(404).json({
          success: false,
          message: result.error
        });
        return;
      }

      res.json({
        success: true,
        data: {
          notificationId: result.notification!.id,
          status: result.notification!.status,
          recipientEmail: result.notification!.recipientEmail,
          subject: result.notification!.subject,
          sentAt: result.notification!.sentAt,
          deliveredAt: result.notification!.deliveredAt,
          openedAt: result.notification!.openedAt,
          clickedAt: result.notification!.clickedAt,
          bouncedAt: result.notification!.bouncedAt,
          errorMessage: result.notification!.errorMessage
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Notification status API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get email analytics
   * GET /api/notifications/analytics/:organizationId
   */
  async getEmailAnalytics(req: Request, res: Response): Promise<void> {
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

      const analytics = await this.emailNotificationService.getEmailAnalytics(
        organizationId,
        Number(days)
      );

      res.json({
        success: true,
        data: {
          period: {
            days: Number(days),
            endDate: new Date().toISOString(),
            startDate: new Date(Date.now() - Number(days) * 24 * 60 * 60 * 1000).toISOString()
          },
          summary: {
            totalSent: analytics.totalSent,
            totalDelivered: analytics.totalDelivered,
            totalOpened: analytics.totalOpened,
            totalClicked: analytics.totalClicked,
            totalBounced: analytics.totalBounced
          },
          rates: {
            deliveryRate: Math.round(analytics.deliveryRate * 100) / 100,
            openRate: Math.round(analytics.openRate * 100) / 100,
            clickRate: Math.round(analytics.clickRate * 100) / 100,
            bounceRate: Math.round(analytics.bounceRate * 100) / 100
          },
          byTemplate: analytics.byTemplate
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Email analytics API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Create email template
   * POST /api/notifications/templates
   */
  async createEmailTemplate(req: Request, res: Response): Promise<void> {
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

      const templateData = req.body;

      const result = await this.emailNotificationService.createEmailTemplate(templateData);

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
          templateId: result.templateId
        },
        message: 'Email template created successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Email template creation API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Schedule overdue reminders
   * POST /api/notifications/reminders/overdue
   */
  async scheduleOverdueReminders(req: Request, res: Response): Promise<void> {
    try {
      const result = await this.emailNotificationService.scheduleOverdueReminders();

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
          remindersScheduled: result.remindersScheduled
        },
        message: `${result.remindersScheduled} overdue reminders scheduled successfully`
      });

      logger.log(LogLevel.INFO, LogCategory.API, 'Overdue reminders scheduled via API', undefined, undefined, {
        remindersScheduled: result.remindersScheduled
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Overdue reminders API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }
}