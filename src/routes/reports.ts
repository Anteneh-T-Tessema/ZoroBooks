import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ReportingController } from '../controllers/ReportingController';
import { AuthMiddleware } from '../middleware/auth';

export function createReportRoutes(em: EntityManager): Router {
  const router = Router();
  const reportingController = new ReportingController(em);

  // All routes require authentication and organization isolation
  router.use(AuthMiddleware.authenticate);
  router.use(AuthMiddleware.enforceOrganizationIsolation);

  // Financial statement routes
  router.get('/income-statement', ReportingController.dateRangeValidation, reportingController.getIncomeStatement);
  router.get('/balance-sheet', reportingController.getBalanceSheet);
  router.get('/cash-flow', ReportingController.dateRangeValidation, reportingController.getCashFlowStatement);
  router.get('/trial-balance', reportingController.getTrialBalance);
  
  // Account analysis routes
  router.get('/accounts/:accountId/transactions', reportingController.getTransactionDrillDown);
  router.get('/accounts/balances', reportingController.getAccountBalances);
  
  // Dashboard and summary routes
  router.get('/summary', reportingController.getFinancialSummary);
  
  // Export routes
  router.get('/export/:reportType', reportingController.exportReport);

  return router;
}