import { Router, Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { RecurringBillingController } from '../controllers/RecurringBillingController';
import { body, param, query } from 'express-validator';

export function createRecurringBillingRoutes(em: EntityManager): Router {
  const router = Router();
  const recurringBillingController = new RecurringBillingController(em);

  // Validation middleware
  const validateUUID = (field: string) => [
    param(field)
      .isUUID()
      .withMessage(`${field} must be a valid UUID`)
  ];

  const validateCreateRecurringInvoice = [
    body('customerId')
      .isUUID()
      .withMessage('Customer ID must be a valid UUID'),
    body('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID'),
    body('title')
      .isString()
      .isLength({ min: 1, max: 200 })
      .withMessage('Title must be between 1 and 200 characters'),
    body('description')
      .optional()
      .isString()
      .isLength({ max: 1000 })
      .withMessage('Description must not exceed 1000 characters'),
    body('schedule')
      .isObject()
      .withMessage('Schedule is required'),
    body('schedule.frequency')
      .isIn(['daily', 'weekly', 'monthly', 'quarterly', 'semi_annually', 'annually', 'custom'])
      .withMessage('Invalid billing frequency'),
    body('schedule.interval')
      .isInt({ min: 1, max: 12 })
      .withMessage('Interval must be between 1 and 12'),
    body('schedule.dayOfMonth')
      .optional()
      .isInt({ min: 1, max: 31 })
      .withMessage('Day of month must be between 1 and 31'),
    body('schedule.dayOfWeek')
      .optional()
      .isInt({ min: 0, max: 6 })
      .withMessage('Day of week must be between 0 (Sunday) and 6 (Saturday)'),
    body('schedule.monthOfYear')
      .optional()
      .isInt({ min: 1, max: 12 })
      .withMessage('Month of year must be between 1 and 12'),
    body('schedule.timezone')
      .isString()
      .withMessage('Timezone is required'),
    body('schedule.startDate')
      .isISO8601()
      .withMessage('Start date must be a valid ISO 8601 date'),
    body('schedule.endDate')
      .optional()
      .isISO8601()
      .withMessage('End date must be a valid ISO 8601 date'),
    body('schedule.maxOccurrences')
      .optional()
      .isInt({ min: 1 })
      .withMessage('Max occurrences must be a positive integer'),
    body('schedule.skipWeekends')
      .isBoolean()
      .withMessage('Skip weekends must be a boolean'),
    body('schedule.skipHolidays')
      .isBoolean()
      .withMessage('Skip holidays must be a boolean'),
    body('invoiceTemplate')
      .isObject()
      .withMessage('Invoice template is required'),
    body('invoiceTemplate.lineItems')
      .isArray({ min: 1 })
      .withMessage('At least one line item is required'),
    body('invoiceTemplate.lineItems.*.description')
      .isString()
      .isLength({ min: 1, max: 500 })
      .withMessage('Line item description is required and must not exceed 500 characters'),
    body('invoiceTemplate.lineItems.*.quantity')
      .isFloat({ min: 0.01 })
      .withMessage('Line item quantity must be greater than 0'),
    body('invoiceTemplate.lineItems.*.unitPrice')
      .isFloat({ min: 0 })
      .withMessage('Line item unit price must be non-negative'),
    body('invoiceTemplate.taxConfiguration')
      .isObject()
      .withMessage('Tax configuration is required'),
    body('invoiceTemplate.paymentTerms')
      .isString()
      .withMessage('Payment terms are required'),
    body('invoiceTemplate.dueInDays')
      .isInt({ min: 0, max: 365 })
      .withMessage('Due in days must be between 0 and 365'),
    body('invoiceTemplate.currency')
      .isString()
      .isLength({ min: 3, max: 3 })
      .withMessage('Currency must be a valid 3-letter currency code'),
    body('pricing')
      .isObject()
      .withMessage('Pricing configuration is required'),
    body('pricing.currency')
      .isString()
      .isLength({ min: 3, max: 3 })
      .withMessage('Pricing currency must be a valid 3-letter currency code'),
    body('pricing.allowProration')
      .isBoolean()
      .withMessage('Allow proration must be a boolean'),
    body('settings')
      .isObject()
      .withMessage('Settings are required'),
    body('settings.autoSend')
      .isBoolean()
      .withMessage('Auto send must be a boolean'),
    body('settings.sendReminderDays')
      .isArray()
      .withMessage('Send reminder days must be an array'),
    body('settings.maxRetries')
      .isInt({ min: 0, max: 10 })
      .withMessage('Max retries must be between 0 and 10'),
    body('settings.retryIntervalDays')
      .isInt({ min: 1, max: 30 })
      .withMessage('Retry interval days must be between 1 and 30'),
    body('settings.pauseOnFailure')
      .isBoolean()
      .withMessage('Pause on failure must be a boolean'),
    body('settings.requirePaymentMethod')
      .isBoolean()
      .withMessage('Require payment method must be a boolean'),
    body('settings.allowPartialPayments')
      .isBoolean()
      .withMessage('Allow partial payments must be a boolean'),
    body('settings.gracePeriodDays')
      .isInt({ min: 0, max: 90 })
      .withMessage('Grace period days must be between 0 and 90'),
    body('subscriptionId')
      .optional()
      .isUUID()
      .withMessage('Subscription ID must be a valid UUID'),
    body('templateId')
      .optional()
      .isUUID()
      .withMessage('Template ID must be a valid UUID')
  ];

  const validateUpdateRecurringInvoice = [
    body('title')
      .optional()
      .isString()
      .isLength({ min: 1, max: 200 })
      .withMessage('Title must be between 1 and 200 characters'),
    body('description')
      .optional()
      .isString()
      .isLength({ max: 1000 })
      .withMessage('Description must not exceed 1000 characters'),
    body('status')
      .optional()
      .isIn(['draft', 'active', 'paused', 'cancelled', 'expired', 'failed'])
      .withMessage('Invalid status'),
    body('schedule')
      .optional()
      .isObject()
      .withMessage('Schedule must be an object'),
    body('invoiceTemplate')
      .optional()
      .isObject()
      .withMessage('Invoice template must be an object'),
    body('pricing')
      .optional()
      .isObject()
      .withMessage('Pricing must be an object'),
    body('settings')
      .optional()
      .isObject()
      .withMessage('Settings must be an object')
  ];

  const validatePagination = [
    query('limit')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('Limit must be between 1 and 100'),
    query('offset')
      .optional()
      .isInt({ min: 0 })
      .withMessage('Offset must be a non-negative integer')
  ];

  const validateCustomerQuery = [
    query('status')
      .optional()
      .isIn(['draft', 'active', 'paused', 'cancelled', 'expired', 'failed'])
      .withMessage('Invalid status'),
    ...validatePagination
  ];

  const validateCreateSubscription = [
    body('planId')
      .optional()
      .isUUID()
      .withMessage('Plan ID must be a valid UUID')
  ];

  const validatePauseReason = [
    body('reason')
      .optional()
      .isString()
      .isLength({ max: 500 })
      .withMessage('Reason must not exceed 500 characters')
  ];

  const validateBillingSchedule = [
    body('frequency')
      .isIn(['daily', 'weekly', 'monthly', 'quarterly', 'semi_annually', 'annually', 'custom'])
      .withMessage('Invalid billing frequency'),
    body('interval')
      .isInt({ min: 1, max: 12 })
      .withMessage('Interval must be between 1 and 12'),
    body('dayOfMonth')
      .optional()
      .isInt({ min: 1, max: 31 })
      .withMessage('Day of month must be between 1 and 31'),
    body('dayOfWeek')
      .optional()
      .isInt({ min: 0, max: 6 })
      .withMessage('Day of week must be between 0 and 6'),
    body('monthOfYear')
      .optional()
      .isInt({ min: 1, max: 12 })
      .withMessage('Month of year must be between 1 and 12'),
    body('timezone')
      .isString()
      .withMessage('Timezone is required'),
    body('startDate')
      .isISO8601()
      .withMessage('Start date must be a valid ISO 8601 date'),
    body('endDate')
      .optional()
      .isISO8601()
      .withMessage('End date must be a valid ISO 8601 date'),
    body('maxOccurrences')
      .optional()
      .isInt({ min: 1 })
      .withMessage('Max occurrences must be a positive integer'),
    body('skipWeekends')
      .isBoolean()
      .withMessage('Skip weekends must be a boolean'),
    body('skipHolidays')
      .isBoolean()
      .withMessage('Skip holidays must be a boolean')
  ];

  // Recurring Invoice Routes
  router.post(
    '/invoices',
    validateCreateRecurringInvoice,
    (req: Request, res: Response) => recurringBillingController.createRecurringInvoice(req, res)
  );

  router.put(
    '/invoices/:recurringInvoiceId',
    [...validateUUID('recurringInvoiceId'), ...validateUpdateRecurringInvoice],
    (req: Request, res: Response) => recurringBillingController.updateRecurringInvoice(req, res)
  );

  router.get(
    '/invoices/:recurringInvoiceId',
    validateUUID('recurringInvoiceId'),
    (req: Request, res: Response) => recurringBillingController.getRecurringInvoice(req, res)
  );

  router.get(
    '/customers/:customerId/invoices',
    [...validateUUID('customerId'), ...validateCustomerQuery],
    (req: Request, res: Response) => recurringBillingController.getCustomerRecurringInvoices(req, res)
  );

  // Subscription Routes
  router.post(
    '/invoices/:recurringInvoiceId/subscription',
    [...validateUUID('recurringInvoiceId'), ...validateCreateSubscription],
    (req: Request, res: Response) => recurringBillingController.createSubscription(req, res)
  );

  // Preview and History Routes
  router.get(
    '/invoices/:recurringInvoiceId/preview',
    validateUUID('recurringInvoiceId'),
    (req: Request, res: Response) => recurringBillingController.previewNextInvoice(req, res)
  );

  router.get(
    '/invoices/:recurringInvoiceId/history',
    [...validateUUID('recurringInvoiceId'), ...validatePagination],
    (req: Request, res: Response) => recurringBillingController.getBillingHistory(req, res)
  );

  // Control Routes
  router.post(
    '/invoices/:recurringInvoiceId/pause',
    [...validateUUID('recurringInvoiceId'), ...validatePauseReason],
    (req: Request, res: Response) => recurringBillingController.pauseRecurringInvoice(req, res)
  );

  router.post(
    '/invoices/:recurringInvoiceId/resume',
    validateUUID('recurringInvoiceId'),
    (req: Request, res: Response) => recurringBillingController.resumeRecurringInvoice(req, res)
  );

  // Utility Routes
  router.get(
    '/frequencies',
    (req: Request, res: Response) => recurringBillingController.getBillingFrequencies(req, res)
  );

  router.post(
    '/validate-schedule',
    validateBillingSchedule,
    (req: Request, res: Response) => recurringBillingController.validateBillingSchedule(req, res)
  );

  return router;
}