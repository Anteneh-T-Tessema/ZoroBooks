import { Request, Response } from 'express';
import { InvoiceService, CreateInvoiceData, UpdateInvoiceData, InvoiceSearchFilters, PaginationOptions } from '../services/InvoiceService';
import { InvoiceStatus } from '../models/Invoice';
const { validationResult, body, query, param } = require('express-validator');

export class InvoiceController {
  constructor(private invoiceService: InvoiceService) {}

  /**
   * Create a new invoice
   * POST /api/invoices
   */
  async createInvoice(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const invoiceData: CreateInvoiceData = req.body;
      const invoice = await this.invoiceService.createInvoice(invoiceData);

      res.status(201).json({
        success: true,
        message: 'Invoice created successfully',
        data: invoice
      });
    } catch (error) {
      console.error('Error creating invoice:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to create invoice'
      });
    }
  }

  /**
   * Get invoice by ID
   * GET /api/invoices/:id
   */
  async getInvoiceById(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      const populate = req.query.populate ? String(req.query.populate).split(',') : undefined;
      
      const invoice = await this.invoiceService.getInvoiceById(id, populate);
      
      if (!invoice) {
        res.status(404).json({
          success: false,
          message: 'Invoice not found'
        });
        return;
      }

      res.json({
        success: true,
        data: invoice
      });
    } catch (error) {
      console.error('Error getting invoice:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve invoice'
      });
    }
  }

  /**
   * Get invoice by invoice number
   * GET /api/invoices/by-number/:organizationId/:invoiceNumber
   */
  async getInvoiceByNumber(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { organizationId, invoiceNumber } = req.params;
      
      const invoice = await this.invoiceService.getInvoiceByNumber(organizationId, invoiceNumber);
      
      if (!invoice) {
        res.status(404).json({
          success: false,
          message: 'Invoice not found'
        });
        return;
      }

      res.json({
        success: true,
        data: invoice
      });
    } catch (error) {
      console.error('Error getting invoice by number:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve invoice'
      });
    }
  }

  /**
   * Update invoice
   * PUT /api/invoices/:id
   */
  async updateInvoice(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      const updateData: UpdateInvoiceData = { ...req.body, id };
      
      const invoice = await this.invoiceService.updateInvoice(updateData);

      res.json({
        success: true,
        message: 'Invoice updated successfully',
        data: invoice
      });
    } catch (error) {
      console.error('Error updating invoice:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to update invoice'
      });
    }
  }

  /**
   * Delete invoice
   * DELETE /api/invoices/:id
   */
  async deleteInvoice(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      
      await this.invoiceService.deleteInvoice(id);

      res.json({
        success: true,
        message: 'Invoice deleted successfully'
      });
    } catch (error) {
      console.error('Error deleting invoice:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to delete invoice'
      });
    }
  }

  /**
   * Search invoices with pagination and filtering
   * GET /api/invoices/search
   */
  async searchInvoices(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      // Extract filters from query parameters
      const filters: InvoiceSearchFilters = {
        organizationId: String(req.query.organizationId),
        customerId: req.query.customerId ? String(req.query.customerId) : undefined,
        status: req.query.status ? this.parseStatusFilter(String(req.query.status)) : undefined,
        invoiceNumber: req.query.invoiceNumber ? String(req.query.invoiceNumber) : undefined,
        issueDateFrom: req.query.issueDateFrom ? new Date(String(req.query.issueDateFrom)) : undefined,
        issueDateTo: req.query.issueDateTo ? new Date(String(req.query.issueDateTo)) : undefined,
        dueDateFrom: req.query.dueDateFrom ? new Date(String(req.query.dueDateFrom)) : undefined,
        dueDateTo: req.query.dueDateTo ? new Date(String(req.query.dueDateTo)) : undefined,
        totalMin: req.query.totalMin ? Number(req.query.totalMin) : undefined,
        totalMax: req.query.totalMax ? Number(req.query.totalMax) : undefined,
        currency: req.query.currency ? String(req.query.currency) : undefined,
        overdue: req.query.overdue ? req.query.overdue === 'true' : undefined,
        search: req.query.search ? String(req.query.search) : undefined
      };

      // Extract pagination options
      const pagination: PaginationOptions = {
        page: req.query.page ? Number(req.query.page) : 1,
        limit: req.query.limit ? Number(req.query.limit) : 20,
        sortBy: req.query.sortBy ? String(req.query.sortBy) : 'createdAt',
        sortOrder: req.query.sortOrder === 'ASC' ? 'ASC' : 'DESC'
      };

      const result = await this.invoiceService.searchInvoices(filters, pagination);

      res.json({
        success: true,
        data: result.data,
        pagination: {
          page: result.page,
          limit: result.limit,
          total: result.total,
          totalPages: result.totalPages
        }
      });
    } catch (error) {
      console.error('Error searching invoices:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to search invoices'
      });
    }
  }

  /**
   * Update invoice status
   * PATCH /api/invoices/:id/status
   */
  async updateInvoiceStatus(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      const { status } = req.body;
      
      const invoice = await this.invoiceService.updateInvoiceStatus(id, status);

      res.json({
        success: true,
        message: 'Invoice status updated successfully',
        data: invoice
      });
    } catch (error) {
      console.error('Error updating invoice status:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to update invoice status'
      });
    }
  }

  /**
   * Send invoice
   * POST /api/invoices/:id/send
   */
  async sendInvoice(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      
      const invoice = await this.invoiceService.sendInvoice(id);

      res.json({
        success: true,
        message: 'Invoice sent successfully',
        data: invoice
      });
    } catch (error) {
      console.error('Error sending invoice:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to send invoice'
      });
    }
  }

  /**
   * Mark invoice as viewed
   * POST /api/invoices/:id/viewed
   */
  async markInvoiceAsViewed(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      
      const invoice = await this.invoiceService.markInvoiceAsViewed(id);

      res.json({
        success: true,
        message: 'Invoice marked as viewed',
        data: invoice
      });
    } catch (error) {
      console.error('Error marking invoice as viewed:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to mark invoice as viewed'
      });
    }
  }

  /**
   * Cancel invoice
   * POST /api/invoices/:id/cancel
   */
  async cancelInvoice(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      const { reason } = req.body;
      
      const invoice = await this.invoiceService.cancelInvoice(id, reason);

      res.json({
        success: true,
        message: 'Invoice cancelled successfully',
        data: invoice
      });
    } catch (error) {
      console.error('Error cancelling invoice:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to cancel invoice'
      });
    }
  }

  /**
   * Duplicate invoice
   * POST /api/invoices/:id/duplicate
   */
  async duplicateInvoice(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      const { issueDate, dueDate } = req.body;
      
      const newIssueDate = issueDate ? new Date(issueDate) : undefined;
      const newDueDate = dueDate ? new Date(dueDate) : undefined;
      
      const invoice = await this.invoiceService.duplicateInvoice(id, newIssueDate, newDueDate);

      res.status(201).json({
        success: true,
        message: 'Invoice duplicated successfully',
        data: invoice
      });
    } catch (error) {
      console.error('Error duplicating invoice:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to duplicate invoice'
      });
    }
  }

  /**
   * Get invoice statistics for organization
   * GET /api/invoices/statistics/:organizationId
   */
  async getInvoiceStatistics(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { organizationId } = req.params;
      
      const statistics = await this.invoiceService.getInvoiceStatistics(organizationId);

      res.json({
        success: true,
        data: statistics
      });
    } catch (error) {
      console.error('Error getting invoice statistics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to get invoice statistics'
      });
    }
  }

  /**
   * Parse status filter from query parameter
   */
  private parseStatusFilter(statusParam: string): InvoiceStatus | InvoiceStatus[] {
    const statuses = statusParam.split(',').map(s => s.trim().toUpperCase());
    const validStatuses = statuses.filter(s => Object.values(InvoiceStatus).includes(s as InvoiceStatus));
    
    if (validStatuses.length === 1) {
      return validStatuses[0] as InvoiceStatus;
    } else if (validStatuses.length > 1) {
      return validStatuses as InvoiceStatus[];
    }
    
    return InvoiceStatus.DRAFT; // Default fallback
  }
}

// Validation middleware for invoice creation
export const validateCreateInvoice = [
  body('organizationId')
    .isUUID()
    .withMessage('Organization ID must be a valid UUID'),
  body('customerId')
    .isUUID()
    .withMessage('Customer ID must be a valid UUID'),
  body('templateId')
    .optional()
    .isUUID()
    .withMessage('Template ID must be a valid UUID'),
  body('issueDate')
    .isISO8601()
    .withMessage('Issue date must be a valid date'),
  body('dueDate')
    .isISO8601()
    .withMessage('Due date must be a valid date'),
  body('paymentTerms')
    .optional()
    .isLength({ min: 1, max: 50 })
    .withMessage('Payment terms must be between 1 and 50 characters'),
  body('currency')
    .optional()
    .isLength({ min: 3, max: 3 })
    .withMessage('Currency must be a 3-letter code'),
  body('exchangeRate')
    .optional()
    .isFloat({ min: 0.000001 })
    .withMessage('Exchange rate must be a positive number'),
  body('notes')
    .optional()
    .isLength({ max: 2000 })
    .withMessage('Notes must be less than 2000 characters'),
  body('internalNotes')
    .optional()
    .isLength({ max: 2000 })
    .withMessage('Internal notes must be less than 2000 characters'),
  body('lineItems')
    .isArray({ min: 1 })
    .withMessage('At least one line item is required'),
  body('lineItems.*.description')
    .trim()
    .isLength({ min: 1, max: 500 })
    .withMessage('Line item description is required and must be less than 500 characters'),
  body('lineItems.*.quantity')
    .isFloat({ min: 0.001 })
    .withMessage('Line item quantity must be greater than zero'),
  body('lineItems.*.unitPrice')
    .isFloat({ min: 0 })
    .withMessage('Line item unit price must be non-negative'),
  body('lineItems.*.taxRate')
    .optional()
    .isFloat({ min: 0, max: 1 })
    .withMessage('Line item tax rate must be between 0 and 1'),
  body('lineItems.*.accountId')
    .optional()
    .isUUID()
    .withMessage('Line item account ID must be a valid UUID')
];

// Validation middleware for invoice update
export const validateUpdateInvoice = [
  param('id')
    .isUUID()
    .withMessage('Invoice ID must be a valid UUID'),
  body('issueDate')
    .optional()
    .isISO8601()
    .withMessage('Issue date must be a valid date'),
  body('dueDate')
    .optional()
    .isISO8601()
    .withMessage('Due date must be a valid date'),
  body('paymentTerms')
    .optional()
    .isLength({ min: 1, max: 50 })
    .withMessage('Payment terms must be between 1 and 50 characters'),
  body('currency')
    .optional()
    .isLength({ min: 3, max: 3 })
    .withMessage('Currency must be a 3-letter code'),
  body('exchangeRate')
    .optional()
    .isFloat({ min: 0.000001 })
    .withMessage('Exchange rate must be a positive number'),
  body('notes')
    .optional()
    .isLength({ max: 2000 })
    .withMessage('Notes must be less than 2000 characters'),
  body('internalNotes')
    .optional()
    .isLength({ max: 2000 })
    .withMessage('Internal notes must be less than 2000 characters'),
  body('lineItems')
    .optional()
    .isArray({ min: 1 })
    .withMessage('At least one line item is required if provided'),
  body('lineItems.*.description')
    .optional()
    .trim()
    .isLength({ min: 1, max: 500 })
    .withMessage('Line item description must be less than 500 characters'),
  body('lineItems.*.quantity')
    .optional()
    .isFloat({ min: 0.001 })
    .withMessage('Line item quantity must be greater than zero'),
  body('lineItems.*.unitPrice')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('Line item unit price must be non-negative'),
  body('lineItems.*.taxRate')
    .optional()
    .isFloat({ min: 0, max: 1 })
    .withMessage('Line item tax rate must be between 0 and 1')
];

// Validation middleware for search
export const validateSearchInvoices = [
  query('organizationId')
    .isUUID()
    .withMessage('Organization ID must be a valid UUID'),
  query('customerId')
    .optional()
    .isUUID()
    .withMessage('Customer ID must be a valid UUID'),
  query('status')
    .optional()
    .custom((value: string) => {
      const statuses = value.split(',').map((s: string) => s.trim().toUpperCase());
      const validStatuses = Object.values(InvoiceStatus);
      return statuses.every((s: string) => validStatuses.includes(s as InvoiceStatus));
    })
    .withMessage('Invalid invoice status'),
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
    .isIn(['invoiceNumber', 'issueDate', 'dueDate', 'total', 'status', 'createdAt', 'updatedAt'])
    .withMessage('Invalid sort field'),
  query('sortOrder')
    .optional()
    .isIn(['ASC', 'DESC'])
    .withMessage('Sort order must be ASC or DESC'),
  query('totalMin')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('Total min must be a positive number'),
  query('totalMax')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('Total max must be a positive number')
];

// Validation middleware for status update
export const validateUpdateInvoiceStatus = [
  param('id')
    .isUUID()
    .withMessage('Invoice ID must be a valid UUID'),
  body('status')
    .isIn(Object.values(InvoiceStatus))
    .withMessage('Invalid invoice status')
];

// Validation middleware for UUID parameters
export const validateUUIDParam = [
  param('id')
    .isUUID()
    .withMessage('ID must be a valid UUID')
];

export const validateOrganizationUUID = [
  param('organizationId')
    .isUUID()
    .withMessage('Organization ID must be a valid UUID')
];

export const validateInvoiceNumberParam = [
  param('organizationId')
    .isUUID()
    .withMessage('Organization ID must be a valid UUID'),
  param('invoiceNumber')
    .trim()
    .isLength({ min: 1, max: 50 })
    .withMessage('Invoice number is required and must be less than 50 characters')
];

export const validateCancelInvoice = [
  param('id')
    .isUUID()
    .withMessage('Invoice ID must be a valid UUID'),
  body('reason')
    .optional()
    .isLength({ max: 500 })
    .withMessage('Cancellation reason must be less than 500 characters')
];

export const validateDuplicateInvoice = [
  param('id')
    .isUUID()
    .withMessage('Invoice ID must be a valid UUID'),
  body('issueDate')
    .optional()
    .isISO8601()
    .withMessage('Issue date must be a valid date'),
  body('dueDate')
    .optional()
    .isISO8601()
    .withMessage('Due date must be a valid date')
];