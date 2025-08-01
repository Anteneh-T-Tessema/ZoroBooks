import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { BankController } from '../controllers/BankController';
import { AuthMiddleware } from '../middleware/auth';

export function createBankRoutes(em: EntityManager): Router {
  const router = Router();
  const bankController = new BankController(em);

  // All routes require authentication and organization isolation
  router.use(AuthMiddleware.authenticate);
  router.use(AuthMiddleware.enforceOrganizationIsolation);

  // Bank connection routes
  router.get('/connections', bankController.getBankConnections);
  router.get('/connections/:connectionId', bankController.getBankConnection);
  router.post('/connections', BankController.connectBankValidation, AuthMiddleware.authorize(['admin', 'accountant']), bankController.connectBank);
  router.put('/connections/:connectionId/status', AuthMiddleware.authorize(['admin', 'accountant']), bankController.updateConnectionStatus);
  router.delete('/connections/:connectionId', AuthMiddleware.authorize(['admin', 'accountant']), bankController.deleteBankConnection);
  router.get('/connections/:connectionId/health', bankController.getConnectionHealth);
  
  // Transaction sync routes
  router.post('/connections/:connectionId/sync', BankController.syncTransactionsValidation, AuthMiddleware.authorize(['admin', 'accountant']), bankController.syncTransactions);
  
  // Bank transaction routes
  router.get('/transactions', bankController.getBankTransactions);
  router.get('/transactions/:transactionId', bankController.getBankTransaction);

  return router;
}