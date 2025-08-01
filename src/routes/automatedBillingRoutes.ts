import { Router, Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { AutomatedBillingController } from '../controllers/AutomatedBillingController';
import { body, param, query } from 'express-validator';

export function createAutomatedBillingRoutes(em: EntityManager): Router {
  const router = Router();
  const automatedBillingController = new AutomatedBillingController(em);

  // Validation middleware
  const validateUUID = (field: string) => [
    param(field)
      .isUUID()
      .withMessage(`${field} must be a valid UUID`)
  ];

  const validatePaymentFailure = [
    body('failureReason')
      .isString()
      .isLength({ min: 1, max: 500 })
      .withMessage('Failure reason is required and must not exceed 500 characters'),
    body('failureCode')
      .optional()
      .isString()
      .isLength({ max: 50 })
      .withMessage('Failure code must not exceed 50 characters')
  ];

  const validateDateRange = [
    query('startDate')
      .optional()
      .isISO8601()
      .withMessage('Start date must be a valid ISO 8601 date'),
    query('endDate')
      .optional()
      .isISO8601()
      .withMessage('End date must be a valid ISO 8601 date')
  ];

  // Processing Routes
  router.post(
    '/process',
    (req: Request, res: Response) => automatedBillingController.processBillingJobs(req, res)
  );

  router.post(
    '/generate-invoice/:recurringInvoiceId',
    validateUUID('recurringInvoiceId'),
    (req: Request, res: Response) => automatedBillingController.generateRecurringInvoice(req, res)
  );

  router.post(
    '/process-payment/:invoiceId',
    validateUUID('invoiceId'),
    (req: Request, res: Response) => automatedBillingController.processAutomaticPayment(req, res)
  );

  // Failure Handling Routes
  router.post(
    '/handle-failure/:invoiceId',
    [...validateUUID('invoiceId'), ...validatePaymentFailure],
    (req: Request, res: Response) => automatedBillingController.handlePaymentFailure(req, res)
  );

  // Dunning Routes
  router.post(
    '/start-dunning/:invoiceId',
    validateUUID('invoiceId'),
    (req: Request, res: Response) => automatedBillingController.startDunningProcess(req, res)
  );

  // Metrics and Monitoring Routes
  router.get(
    '/metrics/:organizationId',
    [...validateUUID('organizationId'), ...validateDateRange],
    (req: Request, res: Response) => automatedBillingController.getBillingMetrics(req, res)
  );

  router.get(
    '/health',
    (req: Request, res: Response) => automatedBillingController.getBillingHealth(req, res)
  );

  // Reference Data Routes
  router.get(
    '/job-statuses',
    (req: Request, res: Response) => automatedBillingController.getBillingJobStatuses(req, res)
  );

  router.get(
    '/dunning-statuses',
    (req: Request, res: Response) => automatedBillingController.getDunningStatuses(req, res)
  );

  router.get(
    '/failure-types',
    (req: Request, res: Response) => automatedBillingController.getFailureTypes(req, res)
  );

  return router;
}