import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { JournalController } from '../controllers/JournalController';
import { AuthMiddleware } from '../middleware/auth';
import { financialRateLimiter } from '../middleware/security';

export function createJournalRoutes(em: EntityManager): Router {
  const router = Router();
  const journalController = new JournalController(em);

  // Apply financial rate limiting
  router.use(financialRateLimiter);

  // All routes require authentication and organization isolation
  router.use(AuthMiddleware.authenticate);
  router.use(AuthMiddleware.enforceOrganizationIsolation);

  // Journal entry routes
  router.get('/', journalController.getJournalEntries);
  router.get('/:entryId', journalController.getJournalEntry);
  router.post('/', JournalController.createJournalEntryValidation, AuthMiddleware.authorize(['admin', 'accountant']), journalController.createJournalEntry);
  
  // Journal entry actions
  router.post('/:entryId/post', JournalController.postJournalEntryValidation, AuthMiddleware.authorize(['admin', 'accountant']), journalController.postJournalEntry);
  router.post('/:entryId/reverse', JournalController.reverseJournalEntryValidation, AuthMiddleware.authorize(['admin', 'accountant']), journalController.reverseJournalEntry);
  router.get('/:entryId/validate', journalController.validateJournalEntry);
  
  // Trial balance
  router.get('/reports/trial-balance', journalController.getTrialBalance);
  
  // General ledger entries
  router.get('/accounts/:accountId/ledger', journalController.getGeneralLedgerEntries);

  return router;
}