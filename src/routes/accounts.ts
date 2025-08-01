import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { AccountController } from '../controllers/AccountController';
import { AuthMiddleware } from '../middleware/auth';

export function createAccountRoutes(em: EntityManager): Router {
  const router = Router();
  const accountController = new AccountController(em);

  // All routes require authentication and organization isolation
  router.use(AuthMiddleware.authenticate);
  router.use(AuthMiddleware.enforceOrganizationIsolation);

  // Chart of Accounts routes
  router.get('/', accountController.getChartOfAccounts);
  router.get('/hierarchy', accountController.getAccountHierarchy);
  router.post('/default', AuthMiddleware.authorize(['admin', 'accountant']), accountController.createDefaultChartOfAccounts);
  
  // Individual account routes
  router.get('/:accountId', accountController.getAccount);
  router.post('/', AccountController.createAccountValidation, AuthMiddleware.authorize(['admin', 'accountant']), accountController.addAccount);
  router.put('/:accountId', AccountController.updateAccountValidation, AuthMiddleware.authorize(['admin', 'accountant']), accountController.updateAccount);
  router.delete('/:accountId', AuthMiddleware.authorize(['admin', 'accountant']), accountController.deactivateAccount);
  
  // Validation and utility routes
  router.get('/validate/structure', accountController.validateAccountStructure);

  return router;
}