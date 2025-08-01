import { Router, Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { EmailNotificationController } from '../controllers/EmailNotificationController';
import { body, param, query } from 'express-validator';

export function createEmailNotificationRoutes(em: EntityManager): Router {
  const router = Router();
  const emailNotificationController = new EmailNotificationController(em);

  // Validation middleware
  const validateInvoiceNotification = [
    param('invoiceId')
      .isUUID()
      .withMessage('Invoice ID must be a valid UUID'),
    body('templateType')
      .isIn([
        'invoice_created', 'invoice_sent', 'invoice_reminder', 'invoice_overdue'
      ])
      .withMessage('Invalid template type for invoice notification'),
    body('customVariables')
      .optional()
      .isObject()
      .withMessage('Custom variables must be an object')
  ];

  const validatePaymentNotification = [
    param('paymentId')
      .isUUID()
      .withMessage('Payment ID must be a valid UUID'),
    body('templateType')
      .isIn([
        'payment_received', 'payment_failed', 'payment_refunded'
      ])
      .withMessage('Invalid template type for payment notification'),
    body('customVariables')
      .optional()
      .isObject()
      .withMessage('Custom variables must be an object')
  ];

  const validateCustomNotification = [
    body('recipientEmail')
      .isEmail()
      .withMessage('Valid recipient email is required'),
    body('recipientName')
      .isString()
      .isLength({ min: 1, max: 100 })
      .withMessage('Recipient name must be 1-100 characters'),
    body('templateId')
      .isString()
      .withMessage('Template ID is required'),
    body('variables')
      .isObject()
      .withMessage('Variables must be an object'),
    body('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID')
  ];

  const validateEmailTracking = [
    body('notificationId')
      .isString()
      .withMessage('Notification ID is required'),
    body('event')
      .isIn(['delivered', 'opened', 'clicked', 'bounced'])
      .withMessage('Invalid tracking event'),
    body('linkUrl')
      .optional()
      .isURL()
      .withMessage('Link URL must be a valid URL'),
    body('metadata')
      .optional()
      .isObject()
      .withMessage('Metadata must be an object')
  ];

  const validateNotificationId = [
    param('notificationId')
      .isString()
      .withMessage('Notification ID is required')
  ];

  const validateOrganizationId = [
    param('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID')
  ];

  const validateAnalyticsQuery = [
    query('days')
      .optional()
      .isInt({ min: 1, max: 365 })
      .withMessage('Days must be between 1 and 365')
  ];

  const validateEmailTemplate = [
    body('name')
      .isString()
      .isLength({ min: 1, max: 100 })
      .withMessage('Template name must be 1-100 characters'),
    body('type')
      .isIn([
        'invoice_created', 'invoice_sent', 'invoice_reminder', 'invoice_overdue',
        'payment_received', 'payment_failed', 'payment_refunded',
        'welcome', 'password_reset', 'custom'
      ])
      .withMessage('Invalid template type'),
    body('subject')
      .isString()
      .isLength({ min: 1, max: 200 })
      .withMessage('Subject must be 1-200 characters'),
    body('htmlContent')
      .isString()
      .isLength({ min: 1 })
      .withMessage('HTML content is required'),
    body('textContent')
      .isString()
      .isLength({ min: 1 })
      .withMessage('Text content is required'),
    body('variables')
      .isArray()
      .withMessage('Variables must be an array'),
    body('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID'),
    body('isActive')
      .optional()
      .isBoolean()
      .withMessage('isActive must be a boolean')
  ];

  // Invoice Notification Routes
  router.post(
    '/invoice/:invoiceId',
    validateInvoiceNotification,
    (req: Request, res: Response) => emailNotificationController.sendInvoiceNotification(req, res)
  );

  // Payment Notification Routes
  router.post(
    '/payment/:paymentId',
    validatePaymentNotification,
    (req: Request, res: Response) => emailNotificationController.sendPaymentNotification(req, res)
  );

  // Custom Notification Routes
  router.post(
    '/custom',
    validateCustomNotification,
    (req: Request, res: Response) => emailNotificationController.sendCustomNotification(req, res)
  );

  // Email Tracking Routes
  router.post(
    '/track',
    validateEmailTracking,
    (req: Request, res: Response) => emailNotificationController.trackEmailEvent(req, res)
  );

  // Notification Status Routes
  router.get(
    '/:notificationId/status',
    validateNotificationId,
    (req: Request, res: Response) => emailNotificationController.getNotificationStatus(req, res)
  );

  // Analytics Routes
  router.get(
    '/analytics/:organizationId',
    [...validateOrganizationId, ...validateAnalyticsQuery],
    (req: Request, res: Response) => emailNotificationController.getEmailAnalytics(req, res)
  );

  // Template Management Routes
  router.post(
    '/templates',
    validateEmailTemplate,
    (req: Request, res: Response) => emailNotificationController.createEmailTemplate(req, res)
  );

  // Reminder Routes
  router.post(
    '/reminders/overdue',
    (req: Request, res: Response) => emailNotificationController.scheduleOverdueReminders(req, res)
  );

  return router;
}