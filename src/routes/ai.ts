import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { AIController } from '../controllers/AIController';
import { AuthMiddleware } from '../middleware/auth';

export function createAIRoutes(em: EntityManager): Router {
  const router = Router();
  const aiController = new AIController(em);

  // All routes require authentication and organization isolation
  router.use(AuthMiddleware.authenticate);
  router.use(AuthMiddleware.enforceOrganizationIsolation);

  // Transaction categorization routes
  router.post('/categorize/:transactionId', AIController.categorizeTransactionValidation, AuthMiddleware.authorize(['admin', 'accountant']), aiController.categorizeTransaction);
  router.post('/categorize/bulk', AIController.bulkCategorizeValidation, AuthMiddleware.authorize(['admin', 'accountant']), aiController.bulkCategorize);
  
  // AI suggestion routes
  router.get('/suggestions', aiController.getAISuggestions);
  router.get('/suggestions/pending', aiController.getPendingSuggestions);
  router.get('/suggestions/:suggestionId', aiController.getAISuggestion);
  router.post('/suggestions/:suggestionId/approve', AIController.approveSuggestionValidation, AuthMiddleware.authorize(['admin', 'accountant']), aiController.approveSuggestion);
  
  // Analytics and insights
  router.get('/stats', aiController.getCategorizationStats);
  router.get('/insights', aiController.getLearningInsights);
  
  // Configuration routes (admin only)
  router.put('/rules', AuthMiddleware.authorize(['admin']), aiController.updateCategorizationRules);

  return router;
}