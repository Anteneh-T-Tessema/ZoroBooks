import { Router, Request, Response } from 'express';
import { 
  InvoiceController, 
  validateCreateInvoice, 
  validateUpdateInvoice, 
  validateSearchInvoices, 
  validateUUIDParam, 
  validateOrganizationUUID, 
  validateInvoiceNumberParam,
  validateUpdateInvoiceStatus,
  validateCancelInvoice,
  validateDuplicateInvoice
} from '../controllers/InvoiceController';
import { InvoiceService } from '../services/InvoiceService';
import { EntityManager } from '@mikro-orm/core';

export function createInvoiceRoutes(em: EntityManager): Router {
  const router = Router();
  const invoiceService = new InvoiceService(em);
  const invoiceController = new InvoiceController(invoiceService);

  // Create invoice
  router.post(
    '/',
    validateCreateInvoice,
    (req: Request, res: Response) => invoiceController.createInvoice(req, res)
  );

  // List invoices (must be before /:id to avoid conflicts)
  router.get(
    '/',
    validateSearchInvoices,
    (req: Request, res: Response) => invoiceController.searchInvoices(req, res)
  );

  // Search invoices (must be before /:id to avoid conflicts)
  router.get(
    '/search',
    validateSearchInvoices,
    (req: Request, res: Response) => invoiceController.searchInvoices(req, res)
  );

  // Get invoice statistics
  router.get(
    '/statistics/:organizationId',
    validateOrganizationUUID,
    (req: Request, res: Response) => invoiceController.getInvoiceStatistics(req, res)
  );

  // Get invoice by invoice number
  router.get(
    '/by-number/:organizationId/:invoiceNumber',
    validateInvoiceNumberParam,
    (req: Request, res: Response) => invoiceController.getInvoiceByNumber(req, res)
  );

  // Get invoice by ID
  router.get(
    '/:id',
    validateUUIDParam,
    (req: Request, res: Response) => invoiceController.getInvoiceById(req, res)
  );

  // Update invoice
  router.put(
    '/:id',
    validateUpdateInvoice,
    (req: Request, res: Response) => invoiceController.updateInvoice(req, res)
  );

  // Delete invoice
  router.delete(
    '/:id',
    validateUUIDParam,
    (req: Request, res: Response) => invoiceController.deleteInvoice(req, res)
  );

  // Update invoice status
  router.patch(
    '/:id/status',
    validateUpdateInvoiceStatus,
    (req: Request, res: Response) => invoiceController.updateInvoiceStatus(req, res)
  );

  // Send invoice
  router.post(
    '/:id/send',
    validateUUIDParam,
    (req: Request, res: Response) => invoiceController.sendInvoice(req, res)
  );

  // Mark invoice as viewed
  router.post(
    '/:id/viewed',
    validateUUIDParam,
    (req: Request, res: Response) => invoiceController.markInvoiceAsViewed(req, res)
  );

  // Cancel invoice
  router.post(
    '/:id/cancel',
    validateCancelInvoice,
    (req: Request, res: Response) => invoiceController.cancelInvoice(req, res)
  );

  // Duplicate invoice
  router.post(
    '/:id/duplicate',
    validateDuplicateInvoice,
    (req: Request, res: Response) => invoiceController.duplicateInvoice(req, res)
  );

  return router;
}