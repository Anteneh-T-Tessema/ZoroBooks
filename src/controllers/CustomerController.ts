import { Request, Response } from 'express';
import { CustomerService, CreateCustomerData, UpdateCustomerData, CustomerSearchFilters, PaginationOptions } from '../services/CustomerService';
import { EntityManager } from '@mikro-orm/core';
const { validationResult, body, query, param } = require('express-validator');

export class CustomerController {
  constructor(private customerService: CustomerService) {}

  /**
   * Create a new customer
   * POST /api/customers
   */
  async createCustomer(req: Request, res: Response): Promise<void> {
    try {
      // Check validation results
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const customerData: CreateCustomerData = req.body;
      const customer = await this.customerService.createCustomer(customerData);

      res.status(201).json({
        success: true,
        message: 'Customer created successfully',
        data: customer
      });
    } catch (error) {
      console.error('Error creating customer:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to create customer'
      });
    }
  }

  /**
   * Get customer by ID
   * GET /api/customers/:id
   */
  async getCustomerById(req: Request, res: Response): Promise<void> {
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
      
      const customer = await this.customerService.getCustomerById(id, populate);
      
      if (!customer) {
        res.status(404).json({
          success: false,
          message: 'Customer not found'
        });
        return;
      }

      res.json({
        success: true,
        data: customer
      });
    } catch (error) {
      console.error('Error getting customer:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve customer'
      });
    }
  }

  /**
   * Get customer by customer number
   * GET /api/customers/by-number/:organizationId/:customerNumber
   */
  async getCustomerByNumber(req: Request, res: Response): Promise<void> {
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

      const { organizationId, customerNumber } = req.params;
      
      const customer = await this.customerService.getCustomerByNumber(organizationId, customerNumber);
      
      if (!customer) {
        res.status(404).json({
          success: false,
          message: 'Customer not found'
        });
        return;
      }

      res.json({
        success: true,
        data: customer
      });
    } catch (error) {
      console.error('Error getting customer by number:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve customer'
      });
    }
  }

  /**
   * Update customer
   * PUT /api/customers/:id
   */
  async updateCustomer(req: Request, res: Response): Promise<void> {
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
      const updateData: UpdateCustomerData = { ...req.body, id };
      
      const customer = await this.customerService.updateCustomer(updateData);

      res.json({
        success: true,
        message: 'Customer updated successfully',
        data: customer
      });
    } catch (error) {
      console.error('Error updating customer:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to update customer'
      });
    }
  }

  /**
   * Delete customer
   * DELETE /api/customers/:id
   */
  async deleteCustomer(req: Request, res: Response): Promise<void> {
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
      
      await this.customerService.deleteCustomer(id);

      res.json({
        success: true,
        message: 'Customer deleted successfully'
      });
    } catch (error) {
      console.error('Error deleting customer:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to delete customer'
      });
    }
  }

  /**
   * Search customers with pagination and filtering
   * GET /api/customers/search
   */
  async searchCustomers(req: Request, res: Response): Promise<void> {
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
      const filters: CustomerSearchFilters = {
        organizationId: String(req.query.organizationId),
        search: req.query.search ? String(req.query.search) : undefined,
        companyName: req.query.companyName ? String(req.query.companyName) : undefined,
        email: req.query.email ? String(req.query.email) : undefined,
        customerNumber: req.query.customerNumber ? String(req.query.customerNumber) : undefined,
        paymentTerms: req.query.paymentTerms ? String(req.query.paymentTerms) : undefined,
        currency: req.query.currency ? String(req.query.currency) : undefined,
        taxExempt: req.query.taxExempt ? req.query.taxExempt === 'true' : undefined,
        portalAccess: req.query.portalAccess ? req.query.portalAccess === 'true' : undefined,
        creditLimitMin: req.query.creditLimitMin ? Number(req.query.creditLimitMin) : undefined,
        creditLimitMax: req.query.creditLimitMax ? Number(req.query.creditLimitMax) : undefined,
        createdAfter: req.query.createdAfter ? new Date(String(req.query.createdAfter)) : undefined,
        createdBefore: req.query.createdBefore ? new Date(String(req.query.createdBefore)) : undefined
      };

      // Extract pagination options
      const pagination: PaginationOptions = {
        page: req.query.page ? Number(req.query.page) : 1,
        limit: req.query.limit ? Number(req.query.limit) : 20,
        sortBy: req.query.sortBy ? String(req.query.sortBy) : 'createdAt',
        sortOrder: req.query.sortOrder === 'ASC' ? 'ASC' : 'DESC'
      };

      const result = await this.customerService.searchCustomers(filters, pagination);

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
      console.error('Error searching customers:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to search customers'
      });
    }
  }

  /**
   * Get customer balance
   * GET /api/customers/:id/balance
   */
  async getCustomerBalance(req: Request, res: Response): Promise<void> {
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
      
      const balance = await this.customerService.getCustomerBalance(id);

      res.json({
        success: true,
        data: balance
      });
    } catch (error) {
      console.error('Error getting customer balance:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to get customer balance'
      });
    }
  }

  /**
   * Get customer statistics for organization
   * GET /api/customers/statistics/:organizationId
   */
  async getCustomerStatistics(req: Request, res: Response): Promise<void> {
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
      
      const statistics = await this.customerService.getCustomerStatistics(organizationId);

      res.json({
        success: true,
        data: statistics
      });
    } catch (error) {
      console.error('Error getting customer statistics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to get customer statistics'
      });
    }
  }

  /**
   * Get customer invoices
   * GET /api/customers/:id/invoices
   */
  async getCustomerInvoices(req: Request, res: Response): Promise<void> {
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
      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 20;
      const status = req.query.status ? String(req.query.status) : undefined;
      
      const invoices = await this.customerService.getCustomerInvoices(id, { page, limit, status });

      res.json({
        success: true,
        data: invoices.data,
        pagination: {
          page: invoices.page,
          limit: invoices.limit,
          total: invoices.total,
          totalPages: invoices.totalPages
        }
      });
    } catch (error) {
      console.error('Error getting customer invoices:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to get customer invoices'
      });
    }
  }
}

// Validation middleware for customer creation
export const validateCreateCustomer = [
  body('organizationId')
    .isUUID()
    .withMessage('Organization ID must be a valid UUID'),
  body('contactName')
    .trim()
    .isLength({ min: 1, max: 255 })
    .withMessage('Contact name is required and must be less than 255 characters'),
  body('email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Valid email is required'),
  body('companyName')
    .optional()
    .trim()
    .isLength({ max: 255 })
    .withMessage('Company name must be less than 255 characters'),
  body('phone')
    .optional()
    .trim()
    .isLength({ max: 50 })
    .withMessage('Phone must be less than 50 characters'),
  body('billingAddress.street1')
    .trim()
    .isLength({ min: 1, max: 255 })
    .withMessage('Billing address street1 is required'),
  body('billingAddress.city')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('Billing address city is required'),
  body('billingAddress.state')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('Billing address state is required'),
  body('billingAddress.postalCode')
    .trim()
    .isLength({ min: 1, max: 20 })
    .withMessage('Billing address postal code is required'),
  body('billingAddress.country')
    .trim()
    .isLength({ min: 2, max: 2 })
    .withMessage('Billing address country must be a 2-letter country code'),
  body('paymentTerms')
    .optional()
    .isIn(['Net 15', 'Net 30', 'Net 45', 'Net 60', 'Net 90', 'Due on Receipt', 'COD', '2/10 Net 30', '1/10 Net 30'])
    .withMessage('Invalid payment terms'),
  body('creditLimit')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('Credit limit must be a positive number'),
  body('taxExempt')
    .optional()
    .isBoolean()
    .withMessage('Tax exempt must be a boolean'),
  body('currency')
    .optional()
    .isIn(['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CHF', 'CNY', 'INR', 'BRL'])
    .withMessage('Invalid currency code'),
  body('portalAccess')
    .optional()
    .isBoolean()
    .withMessage('Portal access must be a boolean')
];

// Validation middleware for customer update
export const validateUpdateCustomer = [
  param('id')
    .isUUID()
    .withMessage('Customer ID must be a valid UUID'),
  body('contactName')
    .optional()
    .trim()
    .isLength({ min: 1, max: 255 })
    .withMessage('Contact name must be less than 255 characters'),
  body('email')
    .optional()
    .isEmail()
    .normalizeEmail()
    .withMessage('Valid email is required'),
  body('companyName')
    .optional()
    .trim()
    .isLength({ max: 255 })
    .withMessage('Company name must be less than 255 characters'),
  body('phone')
    .optional()
    .trim()
    .isLength({ max: 50 })
    .withMessage('Phone must be less than 50 characters'),
  body('paymentTerms')
    .optional()
    .isIn(['Net 15', 'Net 30', 'Net 45', 'Net 60', 'Net 90', 'Due on Receipt', 'COD', '2/10 Net 30', '1/10 Net 30'])
    .withMessage('Invalid payment terms'),
  body('creditLimit')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('Credit limit must be a positive number'),
  body('taxExempt')
    .optional()
    .isBoolean()
    .withMessage('Tax exempt must be a boolean'),
  body('currency')
    .optional()
    .isIn(['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CHF', 'CNY', 'INR', 'BRL'])
    .withMessage('Invalid currency code'),
  body('portalAccess')
    .optional()
    .isBoolean()
    .withMessage('Portal access must be a boolean')
];

// Validation middleware for search
export const validateSearchCustomers = [
  query('organizationId')
    .isUUID()
    .withMessage('Organization ID must be a valid UUID'),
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
    .isIn(['contactName', 'companyName', 'email', 'customerNumber', 'createdAt', 'updatedAt'])
    .withMessage('Invalid sort field'),
  query('sortOrder')
    .optional()
    .isIn(['ASC', 'DESC'])
    .withMessage('Sort order must be ASC or DESC'),
  query('creditLimitMin')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('Credit limit min must be a positive number'),
  query('creditLimitMax')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('Credit limit max must be a positive number')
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

export const validateCustomerNumberParam = [
  param('organizationId')
    .isUUID()
    .withMessage('Organization ID must be a valid UUID'),
  param('customerNumber')
    .trim()
    .isLength({ min: 1, max: 50 })
    .withMessage('Customer number is required and must be less than 50 characters')
];