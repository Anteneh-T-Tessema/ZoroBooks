import { Router, Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { PortalPaymentController } from '../controllers/PortalPaymentController';
import { body, param, query } from 'express-validator';

export function createPortalPaymentRoutes(em: EntityManager): Router {
  const router = Router();
  const paymentController = new PortalPaymentController(em);

  // Validation middleware
  const validateUUID = (field: string) => [
    param(field)
      .isUUID()
      .withMessage(`${field} must be a valid UUID`)
  ];

  const validatePaymentRequest = [
    body('invoiceId')
      .isUUID()
      .withMessage('Invoice ID must be a valid UUID'),
    body('customerId')
      .isUUID()
      .withMessage('Customer ID must be a valid UUID'),
    body('amount')
      .isFloat({ min: 0.01, max: 100000 })
      .withMessage('Amount must be between 0.01 and 100,000'),
    body('currency')
      .isString()
      .isLength({ min: 3, max: 3 })
      .withMessage('Currency must be a valid 3-letter currency code'),
    body('paymentMethodId')
      .optional()
      .isString()
      .withMessage('Payment method ID must be a string'),
    body('savePaymentMethod')
      .optional()
      .isBoolean()
      .withMessage('Save payment method must be a boolean'),
    body('paymentMethodData')
      .optional()
      .isObject()
      .withMessage('Payment method data must be an object'),
    body('paymentMethodData.type')
      .optional()
      .isIn(['credit_card', 'debit_card', 'bank_account', 'digital_wallet'])
      .withMessage('Invalid payment method type'),
    body('paymentMethodData.cardNumber')
      .optional()
      .isString()
      .isLength({ min: 13, max: 19 })
      .withMessage('Card number must be between 13 and 19 digits'),
    body('paymentMethodData.expiryMonth')
      .optional()
      .isInt({ min: 1, max: 12 })
      .withMessage('Expiry month must be between 1 and 12'),
    body('paymentMethodData.expiryYear')
      .optional()
      .isInt({ min: new Date().getFullYear(), max: new Date().getFullYear() + 20 })
      .withMessage('Expiry year must be valid'),
    body('paymentMethodData.cvv')
      .optional()
      .isString()
      .isLength({ min: 3, max: 4 })
      .withMessage('CVV must be 3 or 4 digits'),
    body('paymentMethodData.holderName')
      .optional()
      .isString()
      .isLength({ min: 1, max: 100 })
      .withMessage('Holder name must be between 1 and 100 characters'),
    body('billingAddress')
      .optional()
      .isObject()
      .withMessage('Billing address must be an object'),
    body('metadata')
      .optional()
      .isObject()
      .withMessage('Metadata must be an object')
  ];

  const validateOneClickPayment = [
    body('customerId')
      .isUUID()
      .withMessage('Customer ID must be a valid UUID'),
    body('invoiceId')
      .isUUID()
      .withMessage('Invoice ID must be a valid UUID'),
    body('paymentMethodId')
      .optional()
      .isString()
      .withMessage('Payment method ID must be a string'),
    body('cvv')
      .optional()
      .isString()
      .isLength({ min: 3, max: 4 })
      .withMessage('CVV must be 3 or 4 digits')
  ];

  const validateSavePaymentMethod = [
    body('customerId')
      .isUUID()
      .withMessage('Customer ID must be a valid UUID'),
    body('paymentMethodData')
      .isObject()
      .withMessage('Payment method data is required'),
    body('paymentMethodData.type')
      .isIn(['credit_card', 'debit_card', 'bank_account', 'digital_wallet'])
      .withMessage('Invalid payment method type'),
    body('paymentMethodData.cardNumber')
      .if(body('paymentMethodData.type').isIn(['credit_card', 'debit_card']))
      .isString()
      .isLength({ min: 13, max: 19 })
      .withMessage('Card number is required for card payments'),
    body('paymentMethodData.expiryMonth')
      .if(body('paymentMethodData.type').isIn(['credit_card', 'debit_card']))
      .isInt({ min: 1, max: 12 })
      .withMessage('Expiry month is required for card payments'),
    body('paymentMethodData.expiryYear')
      .if(body('paymentMethodData.type').isIn(['credit_card', 'debit_card']))
      .isInt({ min: new Date().getFullYear(), max: new Date().getFullYear() + 20 })
      .withMessage('Expiry year is required for card payments'),
    body('paymentMethodData.cvv')
      .if(body('paymentMethodData.type').isIn(['credit_card', 'debit_card']))
      .isString()
      .isLength({ min: 3, max: 4 })
      .withMessage('CVV is required for card payments'),
    body('paymentMethodData.holderName')
      .if(body('paymentMethodData.type').isIn(['credit_card', 'debit_card']))
      .isString()
      .isLength({ min: 1, max: 100 })
      .withMessage('Holder name is required for card payments'),
    body('paymentMethodData.bankAccountNumber')
      .if(body('paymentMethodData.type').equals('bank_account'))
      .isString()
      .isLength({ min: 4, max: 20 })
      .withMessage('Bank account number is required for bank payments'),
    body('paymentMethodData.routingNumber')
      .if(body('paymentMethodData.type').equals('bank_account'))
      .isString()
      .isLength({ min: 9, max: 9 })
      .withMessage('Routing number is required for bank payments'),
    body('paymentMethodData.accountType')
      .if(body('paymentMethodData.type').equals('bank_account'))
      .isIn(['checking', 'savings'])
      .withMessage('Account type must be checking or savings'),
    body('setAsDefault')
      .optional()
      .isBoolean()
      .withMessage('Set as default must be a boolean')
  ];

  const validatePaymentMethodData = [
    body('type')
      .isIn(['credit_card', 'debit_card', 'bank_account', 'digital_wallet'])
      .withMessage('Invalid payment method type'),
    body('cardNumber')
      .if(body('type').isIn(['credit_card', 'debit_card']))
      .isString()
      .matches(/^\d{13,19}$/)
      .withMessage('Card number must be 13-19 digits'),
    body('expiryMonth')
      .if(body('type').isIn(['credit_card', 'debit_card']))
      .isInt({ min: 1, max: 12 })
      .withMessage('Expiry month must be between 1 and 12'),
    body('expiryYear')
      .if(body('type').isIn(['credit_card', 'debit_card']))
      .isInt({ min: new Date().getFullYear() })
      .withMessage('Expiry year must be current year or later'),
    body('cvv')
      .if(body('type').isIn(['credit_card', 'debit_card']))
      .isString()
      .matches(/^\d{3,4}$/)
      .withMessage('CVV must be 3 or 4 digits'),
    body('holderName')
      .if(body('type').isIn(['credit_card', 'debit_card']))
      .isString()
      .isLength({ min: 1, max: 100 })
      .withMessage('Holder name is required for cards')
  ];

  const validateFeeQuery = [
    query('amount')
      .isFloat({ min: 0.01 })
      .withMessage('Amount must be greater than 0'),
    query('currency')
      .optional()
      .isString()
      .isLength({ min: 3, max: 3 })
      .withMessage('Currency must be a valid 3-letter code'),
    query('paymentMethod')
      .optional()
      .isIn(['credit_card', 'debit_card', 'bank_account', 'digital_wallet'])
      .withMessage('Invalid payment method type')
  ];

  // Payment Processing Routes
  router.post(
    '/process',
    validatePaymentRequest,
    (req: Request, res: Response) => paymentController.processPayment(req, res)
  );

  router.post(
    '/one-click',
    validateOneClickPayment,
    (req: Request, res: Response) => paymentController.processOneClickPayment(req, res)
  );

  // Payment Method Management Routes
  router.post(
    '/methods',
    validateSavePaymentMethod,
    (req: Request, res: Response) => paymentController.savePaymentMethod(req, res)
  );

  router.get(
    '/methods/:customerId',
    validateUUID('customerId'),
    (req: Request, res: Response) => paymentController.getPaymentMethods(req, res)
  );

  router.delete(
    '/methods/:customerId/:paymentMethodId',
    [...validateUUID('customerId'), ...validateUUID('paymentMethodId')],
    (req: Request, res: Response) => paymentController.deletePaymentMethod(req, res)
  );

  // Payment Confirmation and Receipt Routes
  router.get(
    '/:paymentId/confirmation',
    validateUUID('paymentId'),
    (req: Request, res: Response) => paymentController.getPaymentConfirmation(req, res)
  );

  router.get(
    '/:paymentId/receipt',
    validateUUID('paymentId'),
    (req: Request, res: Response) => paymentController.getPaymentReceipt(req, res)
  );

  router.get(
    '/:paymentId/receipt.pdf',
    validateUUID('paymentId'),
    (req: Request, res: Response) => paymentController.downloadPaymentReceiptPDF(req, res)
  );

  // Utility Routes
  router.post(
    '/validate-method',
    validatePaymentMethodData,
    (req: Request, res: Response) => paymentController.validatePaymentMethod(req, res)
  );

  router.get(
    '/fees',
    validateFeeQuery,
    (req: Request, res: Response) => paymentController.getProcessingFees(req, res)
  );

  return router;
}