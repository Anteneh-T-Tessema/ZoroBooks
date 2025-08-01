import { Router, Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { PaymentProcessingController } from '../controllers/PaymentProcessingController';
import { body, param, query } from 'express-validator';

export function createPaymentProcessingRoutes(em: EntityManager): Router {
  const router = Router();
  const paymentProcessingController = new PaymentProcessingController(em);

  // Validation middleware
  const validatePaymentProcessing = [
    body('customerId')
      .isUUID()
      .withMessage('Customer ID must be a valid UUID'),
    body('amount')
      .isFloat({ min: 0.01 })
      .withMessage('Amount must be a positive number'),
    body('currency')
      .isLength({ min: 3, max: 3 })
      .isAlpha()
      .withMessage('Currency must be a valid 3-letter currency code'),
    body('invoiceId')
      .optional()
      .isUUID()
      .withMessage('Invoice ID must be a valid UUID'),
    body('paymentMethodToken')
      .optional()
      .isString()
      .withMessage('Payment method token must be a string'),
    body('gateway')
      .optional()
      .isIn(['stripe', 'paypal'])
      .withMessage('Gateway must be either stripe or paypal')
  ];

  const validatePartialPayment = [
    body('invoiceId')
      .isUUID()
      .withMessage('Invoice ID must be a valid UUID'),
    body('amount')
      .isFloat({ min: 0.01 })
      .withMessage('Amount must be a positive number'),
    body('customerId')
      .isUUID()
      .withMessage('Customer ID must be a valid UUID'),
    body('paymentMethodToken')
      .optional()
      .isString()
      .withMessage('Payment method token must be a string'),
    body('gateway')
      .optional()
      .isIn(['stripe', 'paypal'])
      .withMessage('Gateway must be either stripe or paypal')
  ];

  const validatePaymentId = [
    param('paymentId')
      .isUUID()
      .withMessage('Payment ID must be a valid UUID')
  ];

  const validateStatusUpdate = [
    body('status')
      .isIn(['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED', 'REFUNDED', 'PARTIALLY_REFUNDED'])
      .withMessage('Invalid payment status'),
    body('reason')
      .isString()
      .isLength({ min: 1, max: 500 })
      .withMessage('Reason must be a string between 1-500 characters'),
    body('metadata')
      .optional()
      .isObject()
      .withMessage('Metadata must be an object')
  ];

  const validateOrganizationId = [
    param('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID')
  ];

  const validateStatisticsQuery = [
    query('days')
      .optional()
      .isInt({ min: 1, max: 365 })
      .withMessage('Days must be between 1 and 365')
  ];

  const validateRetryQueue = [
    query('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID')
  ];

  const validateProcessRetries = [
    body('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID'),
    body('limit')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('Limit must be between 1 and 100')
  ];

  // Payment Processing Routes
  router.post(
    '/process',
    validatePaymentProcessing,
    (req: Request, res: Response) => paymentProcessingController.processPaymentWithRetry(req, res)
  );

  router.post(
    '/partial',
    validatePartialPayment,
    (req: Request, res: Response) => paymentProcessingController.processPartialPayment(req, res)
  );

  router.post(
    '/retry/:paymentId',
    validatePaymentId,
    (req: Request, res: Response) => paymentProcessingController.retryFailedPayment(req, res)
  );

  // Payment Status Management
  router.put(
    '/:paymentId/status',
    [...validatePaymentId, ...validateStatusUpdate],
    (req: Request, res: Response) => paymentProcessingController.updatePaymentStatus(req, res)
  );

  // Statistics and Monitoring
  router.get(
    '/statistics/:organizationId',
    [...validateOrganizationId, ...validateStatisticsQuery],
    (req: Request, res: Response) => paymentProcessingController.getPaymentProcessingStatistics(req, res)
  );

  router.get(
    '/retry-queue',
    validateRetryQueue,
    (req: Request, res: Response) => paymentProcessingController.getRetryQueueStatus(req, res)
  );

  // Background Processing
  router.post(
    '/process-retries',
    validateProcessRetries,
    (req: Request, res: Response) => paymentProcessingController.processScheduledRetries(req, res)
  );

  return router;
}