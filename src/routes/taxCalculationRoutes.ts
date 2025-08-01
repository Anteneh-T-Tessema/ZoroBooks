import { Router, Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { TaxCalculationController } from '../controllers/TaxCalculationController';
import { body, param, query } from 'express-validator';

export function createTaxCalculationRoutes(em: EntityManager): Router {
  const router = Router();
  const taxCalculationController = new TaxCalculationController(em);

  // Validation middleware
  const validateTaxCalculation = [
    body('customerId')
      .isUUID()
      .withMessage('Customer ID must be a valid UUID'),
    body('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID'),
    body('lineItems')
      .isArray({ min: 1 })
      .withMessage('Line items must be a non-empty array'),
    body('lineItems.*.id')
      .isString()
      .withMessage('Line item ID is required'),
    body('lineItems.*.description')
      .isString()
      .withMessage('Line item description is required'),
    body('lineItems.*.quantity')
      .isFloat({ min: 0.01 })
      .withMessage('Quantity must be a positive number'),
    body('lineItems.*.unitPrice')
      .isFloat({ min: 0 })
      .withMessage('Unit price must be a non-negative number'),
    body('lineItems.*.totalAmount')
      .isFloat({ min: 0 })
      .withMessage('Total amount must be a non-negative number'),
    body('lineItems.*.productType')
      .isIn(['product', 'service'])
      .withMessage('Product type must be either product or service'),
    body('billingAddress')
      .isObject()
      .withMessage('Billing address is required'),
    body('billingAddress.street')
      .isString()
      .withMessage('Street address is required'),
    body('billingAddress.city')
      .isString()
      .withMessage('City is required'),
    body('billingAddress.state')
      .isString()
      .withMessage('State is required'),
    body('billingAddress.postalCode')
      .isString()
      .withMessage('Postal code is required'),
    body('billingAddress.country')
      .isString()
      .isLength({ min: 2, max: 2 })
      .withMessage('Country must be a 2-letter country code'),
    body('shippingAddress')
      .optional()
      .isObject()
      .withMessage('Shipping address must be an object'),
    body('transactionDate')
      .isISO8601()
      .withMessage('Transaction date must be a valid ISO 8601 date'),
    body('currency')
      .isLength({ min: 3, max: 3 })
      .isAlpha()
      .withMessage('Currency must be a valid 3-letter currency code')
  ];

  const validateAddress = [
    body('address')
      .isObject()
      .withMessage('Address is required'),
    body('address.street')
      .isString()
      .withMessage('Street address is required'),
    body('address.city')
      .isString()
      .withMessage('City is required'),
    body('address.state')
      .isString()
      .withMessage('State is required'),
    body('address.postalCode')
      .isString()
      .withMessage('Postal code is required'),
    body('address.country')
      .isString()
      .isLength({ min: 2, max: 2 })
      .withMessage('Country must be a 2-letter country code'),
    body('date')
      .optional()
      .isISO8601()
      .withMessage('Date must be a valid ISO 8601 date')
  ];

  const validateExemptionValidation = [
    body('customerId')
      .isUUID()
      .withMessage('Customer ID must be a valid UUID'),
    body('exemptionCode')
      .isString()
      .isLength({ min: 1, max: 50 })
      .withMessage('Exemption code must be 1-50 characters'),
    body('certificateNumber')
      .optional()
      .isString()
      .isLength({ max: 100 })
      .withMessage('Certificate number must not exceed 100 characters')
  ];

  const validateExemptionCreation = [
    body('customerId')
      .isUUID()
      .withMessage('Customer ID must be a valid UUID'),
    body('exemptionType')
      .isIn(['full', 'partial', 'product_specific', 'service_specific'])
      .withMessage('Invalid exemption type'),
    body('exemptionCode')
      .isString()
      .isLength({ min: 1, max: 50 })
      .withMessage('Exemption code must be 1-50 characters'),
    body('certificateNumber')
      .optional()
      .isString()
      .isLength({ max: 100 })
      .withMessage('Certificate number must not exceed 100 characters'),
    body('validFrom')
      .isISO8601()
      .withMessage('Valid from date must be a valid ISO 8601 date'),
    body('validUntil')
      .optional()
      .isISO8601()
      .withMessage('Valid until date must be a valid ISO 8601 date'),
    body('applicableJurisdictions')
      .isArray()
      .withMessage('Applicable jurisdictions must be an array'),
    body('applicableTaxTypes')
      .isArray()
      .withMessage('Applicable tax types must be an array'),
    body('exemptionPercentage')
      .optional()
      .isFloat({ min: 0, max: 100 })
      .withMessage('Exemption percentage must be between 0 and 100')
  ];

  const validateOrganizationId = [
    param('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID')
  ];

  const validateDateRange = [
    query('startDate')
      .optional()
      .isISO8601()
      .withMessage('Start date must be a valid ISO 8601 date'),
    query('endDate')
      .optional()
      .isISO8601()
      .withMessage('End date must be a valid ISO 8601 date'),
    query('jurisdiction')
      .optional()
      .isString()
      .withMessage('Jurisdiction must be a string')
  ];

  const validateReportType = [
    query('reportType')
      .optional()
      .isIn(['summary', 'detailed', 'compliance'])
      .withMessage('Report type must be summary, detailed, or compliance')
  ];

  // Tax Calculation Routes
  router.post(
    '/calculate',
    validateTaxCalculation,
    (req: Request, res: Response) => taxCalculationController.calculateTax(req, res)
  );

  router.post(
    '/rates',
    validateAddress,
    (req: Request, res: Response) => taxCalculationController.getTaxRates(req, res)
  );

  // Tax Exemption Routes
  router.post(
    '/exemption/validate',
    validateExemptionValidation,
    (req: Request, res: Response) => taxCalculationController.validateTaxExemption(req, res)
  );

  router.post(
    '/exemption',
    validateExemptionCreation,
    (req: Request, res: Response) => taxCalculationController.createTaxExemption(req, res)
  );

  // Tax Reporting Routes
  router.get(
    '/summary/:organizationId',
    [...validateOrganizationId, ...validateDateRange],
    (req: Request, res: Response) => taxCalculationController.getTaxSummary(req, res)
  );

  router.get(
    '/compliance/:organizationId',
    [...validateOrganizationId, ...validateDateRange, ...validateReportType],
    (req: Request, res: Response) => taxCalculationController.getTaxComplianceReport(req, res)
  );

  // Testing Route
  router.post(
    '/test',
    (req: Request, res: Response) => taxCalculationController.testTaxCalculation(req, res)
  );

  return router;
}