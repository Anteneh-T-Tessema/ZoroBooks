import { Router, Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { InvoiceJournalController } from '../controllers/InvoiceJournalController';
import { body, param, query } from 'express-validator';

export function createInvoiceJournalRoutes(em: EntityManager): Router {
  const router = Router();
  const invoiceJournalController = new InvoiceJournalController(em);

  // Validation middleware
  const validateUUID = [
    param('invoiceId')
      .isUUID()
      .withMessage('Invoice ID must be a valid UUID')
  ];

  const validatePaymentId = [
    param('paymentId')
      .isUUID()
      .withMessage('Payment ID must be a valid UUID')
  ];

  const validateOrganizationId = [
    param('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID')
  ];

  const validateRefund = [
    body('refundAmount')
      .isFloat({ min: 0.01 })
      .withMessage('Refund amount must be a positive number'),
    body('reason')
      .optional()
      .isString()
      .isLength({ max: 500 })
      .withMessage('Reason must not exceed 500 characters')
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

  // Journal Entry Creation Routes
  router.post(
    '/invoice/:invoiceId',
    validateUUID,
    (req: Request, res: Response) => invoiceJournalController.createInvoiceJournalEntries(req, res)
  );

  router.post(
    '/payment/:paymentId',
    validatePaymentId,
    (req: Request, res: Response) => invoiceJournalController.createPaymentJournalEntries(req, res)
  );

  router.post(
    '/refund/:paymentId',
    [...validatePaymentId, ...validateRefund],
    (req: Request, res: Response) => invoiceJournalController.createRefundJournalEntries(req, res)
  );

  // Accounts Receivable Routes
  router.get(
    '/ar-aging/:organizationId',
    validateOrganizationId,
    (req: Request, res: Response) => invoiceJournalController.getAccountsReceivableAging(req, res)
  );

  // Tax Liability Routes
  router.get(
    '/tax-liability/:organizationId',
    [...validateOrganizationId, ...validateDateRange],
    (req: Request, res: Response) => invoiceJournalController.getTaxLiabilitySummary(req, res)
  );

  // Summary and Reporting Routes
  router.get(
    '/summary/:organizationId',
    [...validateOrganizationId, ...validateDateRange],
    (req: Request, res: Response) => invoiceJournalController.getJournalEntrySummary(req, res)
  );

  return router;
}