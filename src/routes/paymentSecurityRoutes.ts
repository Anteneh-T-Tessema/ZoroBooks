import { Router, Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { PaymentSecurityController } from '../controllers/PaymentSecurityController';
import { body, param, query } from 'express-validator';

export function createPaymentSecurityRoutes(em: EntityManager): Router {
  const router = Router();
  const paymentSecurityController = new PaymentSecurityController(em);

  // Validation middleware
  const validateSecurePaymentLink = [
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
    body('expirationMinutes')
      .optional()
      .isInt({ min: 1, max: 1440 })
      .withMessage('Expiration minutes must be between 1 and 1440 (24 hours)'),
    body('metadata')
      .optional()
      .isObject()
      .withMessage('Metadata must be an object')
  ];

  const validatePaymentLinkValidation = [
    param('linkId')
      .isUUID()
      .withMessage('Link ID must be a valid UUID'),
    query('token')
      .isString()
      .isLength({ min: 1 })
      .withMessage('Token is required')
  ];

  const validateTokenization = [
    body('customerId')
      .isUUID()
      .withMessage('Customer ID must be a valid UUID'),
    body('paymentMethodData')
      .isObject()
      .withMessage('Payment method data is required'),
    body('paymentMethodData.type')
      .isIn(['card', 'bank_account'])
      .withMessage('Payment method type must be card or bank_account'),
    body('paymentMethodData.cardNumber')
      .if(body('paymentMethodData.type').equals('card'))
      .isString()
      .isLength({ min: 13, max: 19 })
      .withMessage('Card number must be 13-19 digits'),
    body('paymentMethodData.expiryMonth')
      .if(body('paymentMethodData.type').equals('card'))
      .isInt({ min: 1, max: 12 })
      .withMessage('Expiry month must be 1-12'),
    body('paymentMethodData.expiryYear')
      .if(body('paymentMethodData.type').equals('card'))
      .isInt({ min: new Date().getFullYear(), max: new Date().getFullYear() + 20 })
      .withMessage('Expiry year must be current year or later'),
    body('paymentMethodData.cvv')
      .if(body('paymentMethodData.type').equals('card'))
      .isString()
      .isLength({ min: 3, max: 4 })
      .withMessage('CVV must be 3-4 digits'),
    body('paymentMethodData.holderName')
      .optional()
      .isString()
      .isLength({ max: 100 })
      .withMessage('Holder name must not exceed 100 characters'),
    body('paymentMethodData.accountNumber')
      .if(body('paymentMethodData.type').equals('bank_account'))
      .isString()
      .isLength({ min: 4, max: 20 })
      .withMessage('Account number must be 4-20 characters'),
    body('paymentMethodData.routingNumber')
      .if(body('paymentMethodData.type').equals('bank_account'))
      .isString()
      .isLength({ min: 9, max: 9 })
      .withMessage('Routing number must be 9 digits'),
    body('paymentMethodData.accountType')
      .if(body('paymentMethodData.type').equals('bank_account'))
      .isIn(['checking', 'savings'])
      .withMessage('Account type must be checking or savings')
  ];

  const validateFraudDetection = [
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
    body('paymentMethodToken')
      .optional()
      .isString()
      .withMessage('Payment method token must be a string'),
    body('billingAddress')
      .optional()
      .isObject()
      .withMessage('Billing address must be an object'),
    body('billingAddress.street')
      .if(body('billingAddress').exists())
      .isString()
      .withMessage('Street address is required'),
    body('billingAddress.city')
      .if(body('billingAddress').exists())
      .isString()
      .withMessage('City is required'),
    body('billingAddress.state')
      .if(body('billingAddress').exists())
      .isString()
      .withMessage('State is required'),
    body('billingAddress.postalCode')
      .if(body('billingAddress').exists())
      .isString()
      .withMessage('Postal code is required'),
    body('billingAddress.country')
      .if(body('billingAddress').exists())
      .isString()
      .isLength({ min: 2, max: 2 })
      .withMessage('Country must be a 2-letter country code'),
    body('metadata')
      .optional()
      .isObject()
      .withMessage('Metadata must be an object')
  ];

  const validateAuditLog = [
    body('action')
      .isString()
      .isLength({ min: 1, max: 100 })
      .withMessage('Action must be a string between 1-100 characters'),
    body('userId')
      .isUUID()
      .withMessage('User ID must be a valid UUID'),
    body('paymentId')
      .optional()
      .isUUID()
      .withMessage('Payment ID must be a valid UUID'),
    body('details')
      .optional()
      .isObject()
      .withMessage('Details must be an object')
  ];

  // Secure Payment Link Routes
  router.post(
    '/payment-link',
    validateSecurePaymentLink,
    (req: Request, res: Response) => paymentSecurityController.generateSecurePaymentLink(req, res)
  );

  router.get(
    '/payment-link/:linkId/validate',
    validatePaymentLinkValidation,
    (req: Request, res: Response) => paymentSecurityController.validateSecurePaymentLink(req, res)
  );

  // Payment Method Tokenization Routes
  router.post(
    '/tokenize',
    validateTokenization,
    (req: Request, res: Response) => paymentSecurityController.tokenizePaymentMethod(req, res)
  );

  // Fraud Detection Routes
  router.post(
    '/fraud-detection',
    validateFraudDetection,
    (req: Request, res: Response) => paymentSecurityController.performFraudDetection(req, res)
  );

  // PCI Compliance Routes
  router.get(
    '/pci-compliance',
    (req: Request, res: Response) => paymentSecurityController.getPCIComplianceStatus(req, res)
  );

  router.get(
    '/pci-compliance/report',
    (req: Request, res: Response) => paymentSecurityController.getPCIComplianceReport(req, res)
  );

  // Data Security Routes
  router.get(
    '/data-validation',
    (req: Request, res: Response) => paymentSecurityController.validateSensitiveDataStorage(req, res)
  );

  router.post(
    '/data-retention/enforce',
    (req: Request, res: Response) => paymentSecurityController.enforceDataRetentionPolicy(req, res)
  );

  // Audit Routes
  router.post(
    '/audit-log',
    validateAuditLog,
    (req: Request, res: Response) => paymentSecurityController.generateAuditLog(req, res)
  );

  return router;
}