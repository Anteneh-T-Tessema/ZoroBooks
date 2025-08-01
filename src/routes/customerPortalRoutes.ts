import { Router, Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { CustomerPortalController } from '../controllers/CustomerPortalController';
import { body, param, query } from 'express-validator';

export function createCustomerPortalRoutes(em: EntityManager): Router {
  const router = Router();
  const portalController = new CustomerPortalController(em);

  // Validation middleware
  const validateCustomerId = [
    param('customerId')
      .isUUID()
      .withMessage('Customer ID must be a valid UUID')
  ];

  const validateInvoiceId = [
    param('invoiceId')
      .isUUID()
      .withMessage('Invoice ID must be a valid UUID')
  ];

  const validateProfileUpdate = [
    body('name')
      .optional()
      .isString()
      .isLength({ min: 1, max: 100 })
      .withMessage('Name must be between 1 and 100 characters'),
    body('email')
      .optional()
      .isEmail()
      .withMessage('Email must be a valid email address'),
    body('phone')
      .optional()
      .isMobilePhone('any')
      .withMessage('Phone must be a valid phone number'),
    body('company')
      .optional()
      .isString()
      .isLength({ max: 100 })
      .withMessage('Company name must not exceed 100 characters'),
    body('language')
      .optional()
      .isString()
      .isLength({ min: 2, max: 5 })
      .withMessage('Language must be a valid language code'),
    body('timezone')
      .optional()
      .isString()
      .withMessage('Timezone must be a valid timezone string'),
    body('preferredCurrency')
      .optional()
      .isString()
      .isLength({ min: 3, max: 3 })
      .withMessage('Currency must be a valid 3-letter currency code'),
    body('billingAddress')
      .optional()
      .isObject()
      .withMessage('Billing address must be an object'),
    body('billingAddress.street1')
      .optional()
      .isString()
      .isLength({ min: 1, max: 100 })
      .withMessage('Street address is required and must not exceed 100 characters'),
    body('billingAddress.street2')
      .optional()
      .isString()
      .isLength({ max: 100 })
      .withMessage('Street address 2 must not exceed 100 characters'),
    body('billingAddress.city')
      .optional()
      .isString()
      .isLength({ min: 1, max: 50 })
      .withMessage('City is required and must not exceed 50 characters'),
    body('billingAddress.state')
      .optional()
      .isString()
      .isLength({ min: 1, max: 50 })
      .withMessage('State is required and must not exceed 50 characters'),
    body('billingAddress.postalCode')
      .optional()
      .isString()
      .isLength({ min: 1, max: 20 })
      .withMessage('Postal code is required and must not exceed 20 characters'),
    body('billingAddress.country')
      .optional()
      .isString()
      .isLength({ min: 2, max: 2 })
      .withMessage('Country must be a valid 2-letter country code'),
    body('shippingAddress')
      .optional()
      .isObject()
      .withMessage('Shipping address must be an object')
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

  const validateInvoiceFilters = [
    query('status')
      .optional()
      .isIn(['draft', 'sent', 'viewed', 'partial', 'paid', 'overdue', 'cancelled'])
      .withMessage('Invalid invoice status'),
    ...validateDateRange,
    ...validatePagination
  ];

  const validatePaymentFilters = [
    ...validateDateRange,
    ...validatePagination
  ];

  const validateSearchQuery = [
    query('query')
      .isString()
      .isLength({ min: 1, max: 100 })
      .withMessage('Search query must be between 1 and 100 characters'),
    query('status')
      .optional()
      .isIn(['draft', 'sent', 'viewed', 'partial', 'paid', 'overdue', 'cancelled'])
      .withMessage('Invalid invoice status'),
    ...validateDateRange,
    ...validatePagination
  ];

  // Dashboard Routes
  router.get(
    '/dashboard/:customerId',
    validateCustomerId,
    (req: Request, res: Response) => portalController.getDashboard(req, res)
  );

  router.get(
    '/summary/:customerId',
    validateCustomerId,
    (req: Request, res: Response) => portalController.getDashboardSummary(req, res)
  );

  // Profile Routes
  router.get(
    '/profile/:customerId',
    validateCustomerId,
    (req: Request, res: Response) => portalController.getProfile(req, res)
  );

  router.put(
    '/profile/:customerId',
    [...validateCustomerId, ...validateProfileUpdate],
    (req: Request, res: Response) => portalController.updateProfile(req, res)
  );

  // Invoice Routes
  router.get(
    '/invoices/:customerId',
    [...validateCustomerId, ...validateInvoiceFilters],
    (req: Request, res: Response) => portalController.getInvoices(req, res)
  );

  router.get(
    '/invoices/:customerId/search',
    [...validateCustomerId, ...validateSearchQuery],
    (req: Request, res: Response) => portalController.searchInvoices(req, res)
  );

  router.get(
    '/invoices/:customerId/:invoiceId',
    [...validateCustomerId, ...validateInvoiceId],
    (req: Request, res: Response) => portalController.getInvoiceDetails(req, res)
  );

  router.get(
    '/invoices/:customerId/:invoiceId/download',
    [...validateCustomerId, ...validateInvoiceId],
    (req: Request, res: Response) => portalController.downloadInvoice(req, res)
  );

  // Payment Routes
  router.get(
    '/payments/:customerId',
    [...validateCustomerId, ...validatePaymentFilters],
    (req: Request, res: Response) => portalController.getPaymentHistory(req, res)
  );

  // Account Routes
  router.get(
    '/balance/:customerId',
    validateCustomerId,
    (req: Request, res: Response) => portalController.getAccountBalance(req, res)
  );

  // Notification Routes
  router.get(
    '/notifications/:customerId',
    validateCustomerId,
    (req: Request, res: Response) => portalController.getNotifications(req, res)
  );

  return router;
}