import { Router, Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { PdfController } from '../controllers/PdfController';
import { body, param, query, validationResult } from 'express-validator';

export function createPdfRoutes(em: EntityManager): Router {
  const router = Router();
  const pdfController = new PdfController(em);

  // Validation middleware
  const validateInvoiceId = [
    param('invoiceId')
      .isUUID()
      .withMessage('Invoice ID must be a valid UUID')
  ];

  const validateTemplateId = [
    param('templateId')
      .isUUID()
      .withMessage('Template ID must be a valid UUID')
  ];

  const validateOrganizationId = [
    param('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID')
  ];

  const validatePdfOptions = [
    body('format')
      .optional()
      .isIn(['A4', 'Letter', 'Legal'])
      .withMessage('Format must be A4, Letter, or Legal'),
    body('orientation')
      .optional()
      .isIn(['portrait', 'landscape'])
      .withMessage('Orientation must be portrait or landscape'),
    body('margin.top')
      .optional()
      .matches(/^\d+(mm|in|px)$/)
      .withMessage('Top margin must be a valid CSS measurement'),
    body('margin.right')
      .optional()
      .matches(/^\d+(mm|in|px)$/)
      .withMessage('Right margin must be a valid CSS measurement'),
    body('margin.bottom')
      .optional()
      .matches(/^\d+(mm|in|px)$/)
      .withMessage('Bottom margin must be a valid CSS measurement'),
    body('margin.left')
      .optional()
      .matches(/^\d+(mm|in|px)$/)
      .withMessage('Left margin must be a valid CSS measurement'),
    body('printBackground')
      .optional()
      .isBoolean()
      .withMessage('printBackground must be a boolean'),
    body('scale')
      .optional()
      .isFloat({ min: 0.1, max: 2 })
      .withMessage('Scale must be between 0.1 and 2'),
    body('download')
      .optional()
      .isBoolean()
      .withMessage('download must be a boolean'),
    body('templateId')
      .optional()
      .isUUID()
      .withMessage('Template ID must be a valid UUID')
  ];

  const validateBatchGeneration = [
    body('invoiceIds')
      .isArray({ min: 1, max: 50 })
      .withMessage('invoiceIds must be an array with 1-50 items'),
    body('invoiceIds.*')
      .isUUID()
      .withMessage('Each invoice ID must be a valid UUID'),
    body('templateId')
      .optional()
      .isUUID()
      .withMessage('Template ID must be a valid UUID'),
    ...validatePdfOptions
  ];

  const validateTemplatePreview = [
    body('invoiceData')
      .isObject()
      .withMessage('invoiceData must be an object'),
    body('invoiceData.invoice')
      .isObject()
      .withMessage('invoiceData.invoice must be an object'),
    body('invoiceData.customer')
      .isObject()
      .withMessage('invoiceData.customer must be an object'),
    body('invoiceData.company')
      .isObject()
      .withMessage('invoiceData.company must be an object'),
    body('invoiceData.lineItems')
      .isArray({ min: 1 })
      .withMessage('invoiceData.lineItems must be an array with at least one item'),
    body('download')
      .optional()
      .isBoolean()
      .withMessage('download must be a boolean'),
    ...validatePdfOptions
  ];

  // Routes

  // Generate PDF for invoice
  router.post(
    '/invoice/:invoiceId',
    validateInvoiceId,
    validatePdfOptions,
    (req: Request, res: Response) => pdfController.generateInvoicePdf(req, res)
  );

  // Generate PDF from template with custom data
  router.post(
    '/template/:templateId',
    validateTemplateId,
    validateTemplatePreview,
    (req: Request, res: Response) => pdfController.generateTemplatePreviewPdf(req, res)
  );

  // Batch generate PDFs
  router.post(
    '/batch',
    validateBatchGeneration,
    (req: Request, res: Response) => pdfController.batchGeneratePdfs(req, res)
  );

  // Get PDF statistics
  router.get(
    '/statistics/:organizationId',
    validateOrganizationId,
    (req: Request, res: Response) => pdfController.getPdfStatistics(req, res)
  );

  // Download PDF file
  router.get(
    '/download/:invoiceId',
    validateInvoiceId,
    query('templateId')
      .optional()
      .isUUID()
      .withMessage('Template ID must be a valid UUID'),
    (req: Request, res: Response) => pdfController.downloadInvoicePdf(req, res)
  );

  // Preview PDF in browser
  router.get(
    '/preview/:invoiceId',
    validateInvoiceId,
    query('templateId')
      .optional()
      .isUUID()
      .withMessage('Template ID must be a valid UUID'),
    (req: Request, res: Response) => pdfController.previewInvoicePdf(req, res)
  );

  // Health check
  router.get(
    '/health',
    (req: Request, res: Response) => pdfController.healthCheck(req, res)
  );

  return router;
}