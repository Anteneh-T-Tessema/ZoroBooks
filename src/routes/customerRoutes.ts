import { Router, Request, Response } from 'express';
import { CustomerController, validateCreateCustomer, validateUpdateCustomer, validateSearchCustomers, validateUUIDParam, validateOrganizationUUID, validateCustomerNumberParam } from '../controllers/CustomerController';
import { CustomerService } from '../services/CustomerService';
import { EntityManager } from '@mikro-orm/core';

export function createCustomerRoutes(em: EntityManager): Router {
  const router = Router();
  const customerService = new CustomerService(em);
  const customerController = new CustomerController(customerService);

  // Create customer
  router.post(
    '/',
    validateCreateCustomer,
    (req: Request, res: Response) => customerController.createCustomer(req, res)
  );

  // List customers (must be before /:id to avoid conflicts)
  router.get(
    '/',
    validateSearchCustomers,
    (req: Request, res: Response) => customerController.searchCustomers(req, res)
  );

  // Search customers (must be before /:id to avoid conflicts)
  router.get(
    '/search',
    validateSearchCustomers,
    (req: Request, res: Response) => customerController.searchCustomers(req, res)
  );

  // Get customer statistics
  router.get(
    '/statistics/:organizationId',
    validateOrganizationUUID,
    (req: Request, res: Response) => customerController.getCustomerStatistics(req, res)
  );

  // Get customer by customer number
  router.get(
    '/by-number/:organizationId/:customerNumber',
    validateCustomerNumberParam,
    (req: Request, res: Response) => customerController.getCustomerByNumber(req, res)
  );

  // Get customer by ID
  router.get(
    '/:id',
    validateUUIDParam,
    (req: Request, res: Response) => customerController.getCustomerById(req, res)
  );

  // Update customer
  router.put(
    '/:id',
    validateUpdateCustomer,
    (req: Request, res: Response) => customerController.updateCustomer(req, res)
  );

  // Delete customer
  router.delete(
    '/:id',
    validateUUIDParam,
    (req: Request, res: Response) => customerController.deleteCustomer(req, res)
  );

  // Get customer balance
  router.get(
    '/:id/balance',
    validateUUIDParam,
    (req: Request, res: Response) => customerController.getCustomerBalance(req, res)
  );

  // Get customer invoices
  router.get(
    '/:id/invoices',
    validateUUIDParam,
    (req: Request, res: Response) => customerController.getCustomerInvoices(req, res)
  );

  return router;
}