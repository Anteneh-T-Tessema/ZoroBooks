import { Router, Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { PaymentController } from '../controllers/PaymentController';
import { body, param, query } from 'express-validator';

export function createPaymentRoutes(em: EntityManager): Router {
  const router = Router();
  const paymentController = new PaymentController(em);

  // Validation middleware
  const validateCreatePayment = [
    body('amount')
      .isFloat({ min: 0.01 })
      .withMessage('Amount must be a positive number'),
    body('currency')
      .isLength({ min: 3, max: 3 })
      .isAlpha()
      .withMessage('Currency must be a valid 3-letter currency code'),
    body('customerId')
      .isUUID()
      .withMessage('Customer ID must be a valid UUID'),
    body('invoiceId')
      .optional()
      .isUUID()
      .withMessage('Invoice ID must be a valid UUID'),
    body('description')
      .optional()
      .isLength({ max: 500 })
      .withMessage('Description must not exceed 500 characters'),
    body('paymentMethod')
      .optional()
      .isIn(['CREDIT_CARD', 'DEBIT_CARD', 'BANK_TRANSFER', 'PAYPAL', 'STRIPE', 'CASH', 'CHECK', 'WIRE_TRANSFER', 'ACH'])
      .withMessage('Invalid payment method'),
    body('gateway')
      .optional()
      .isIn(['stripe', 'paypal'])
      .withMessage('Gateway must be either stripe or paypal'),
    body('metadata')
      .optional()
      .isObject()
      .withMessage('Metadata must be an object')
  ];

  const validateRefund = [
    body('amount')
      .optional()
      .isFloat({ min: 0.01 })
      .withMessage('Refund amount must be a positive number'),
    body('reason')
      .optional()
      .isLength({ max: 500 })
      .withMessage('Refund reason must not exceed 500 characters')
  ];

  const validateUUID = [
    param('paymentId')
      .isUUID()
      .withMessage('Payment ID must be a valid UUID')
  ];

  const validateOrganizationId = [
    param('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID')
  ];

  const validatePaymentQuery = [
    query('organizationId')
      .optional()
      .isUUID()
      .withMessage('Organization ID must be a valid UUID'),
    query('customerId')
      .optional()
      .isUUID()
      .withMessage('Customer ID must be a valid UUID'),
    query('invoiceId')
      .optional()
      .isUUID()
      .withMessage('Invoice ID must be a valid UUID'),
    query('status')
      .optional()
      .isIn(['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED', 'REFUNDED', 'PARTIALLY_REFUNDED'])
      .withMessage('Invalid payment status'),
    query('paymentMethod')
      .optional()
      .isIn(['CREDIT_CARD', 'DEBIT_CARD', 'BANK_TRANSFER', 'PAYPAL', 'STRIPE', 'CASH', 'CHECK', 'WIRE_TRANSFER', 'ACH'])
      .withMessage('Invalid payment method'),
    query('paymentProcessor')
      .optional()
      .isString()
      .withMessage('Payment processor must be a string'),
    query('startDate')
      .optional()
      .isISO8601()
      .withMessage('Start date must be a valid ISO 8601 date'),
    query('endDate')
      .optional()
      .isISO8601()
      .withMessage('End date must be a valid ISO 8601 date'),
    query('page')
      .optional()
      .isInt({ min: 1 })
      .withMessage('Page must be a positive integer'),
    query('limit')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('Limit must be between 1 and 100'),
    query('sortBy')
      .optional()
      .isIn(['createdAt', 'updatedAt', 'amount', 'status', 'processedAt'])
      .withMessage('Invalid sort field'),
    query('sortOrder')
      .optional()
      .isIn(['ASC', 'DESC'])
      .withMessage('Sort order must be ASC or DESC')
  ];

  const validateStatisticsQuery = [
    query('startDate')
      .optional()
      .isISO8601()
      .withMessage('Start date must be a valid ISO 8601 date'),
    query('endDate')
      .optional()
      .isISO8601()
      .withMessage('End date must be a valid ISO 8601 date')
  ];

  const validateGatewayQuery = [
    query('gateway')
      .optional()
      .isIn(['stripe', 'paypal'])
      .withMessage('Gateway must be either stripe or paypal')
  ];

  // Payment Routes
  router.post(
    '/',
    validateCreatePayment,
    (req: Request, res: Response) => paymentController.createPayment(req, res)
  );

  router.post(
    '/:paymentId/refund',
    [...validateUUID, ...validateRefund],
    (req: Request, res: Response) => paymentController.processRefund(req, res)
  );

  router.get(
    '/:paymentId',
    validateUUID,
    (req: Request, res: Response) => paymentController.getPayment(req, res)
  );

  router.get(
    '/',
    validatePaymentQuery,
    (req: Request, res: Response) => paymentController.getPayments(req, res)
  );

  // Statistics Routes
  router.get(
    '/statistics/:organizationId',
    [...validateOrganizationId, ...validateStatisticsQuery],
    (req: Request, res: Response) => paymentController.getPaymentStatistics(req, res)
  );

  // Gateway Routes
  router.get(
    '/gateways',
    (req: Request, res: Response) => paymentController.getAvailableGateways(req, res)
  );

  router.get(
    '/gateways/health',
    validateGatewayQuery,
    (req: Request, res: Response) => paymentController.testGatewayHealth(req, res)
  );

  // Webhook Routes (no validation needed as they come from external services)
  router.post(
    '/webhooks/stripe',
    (req: Request, res: Response) => paymentController.handleStripeWebhook(req, res)
  );

  router.post(
    '/webhooks/paypal',
    (req: Request, res: Response) => paymentController.handlePayPalWebhook(req, res)
  );

  return router;
}