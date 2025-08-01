import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ExpenseCategorizationController } from '../controllers/ExpenseCategorizationController';

export function createExpenseCategorizationRoutes(em: EntityManager): Router {
  const router = Router();
  const controller = new ExpenseCategorizationController(em);

  /**
   * Expense Categorization Routes
   */

  // Categorize single expense
  router.post('/organizations/:organizationId/expenses/categorize',
    controller.categorizeExpense.bind(controller)
  );

  // Batch categorize multiple expenses
  router.post('/organizations/:organizationId/expenses/batch-categorize',
    controller.batchCategorizeExpenses.bind(controller)
  );

  // Get category predictions for expense data
  router.get('/organizations/:organizationId/expenses/predict-category',
    controller.getCategoryPredictions.bind(controller)
  );

  /**
   * Feedback Routes
   */

  // Provide categorization feedback
  router.post('/organizations/:organizationId/categorization/feedback',
    controller.provideFeedback.bind(controller)
  );

  /**
   * Analytics Routes
   */

  // Get categorization analytics
  router.get('/organizations/:organizationId/categorization/analytics',
    controller.getCategorizationAnalytics.bind(controller)
  );

  // Get categorization history
  router.get('/organizations/:organizationId/categorization/history',
    controller.getCategorizationHistory.bind(controller)
  );

  /**
   * Model Management Routes
   */

  // Train new model
  router.post('/organizations/:organizationId/ml-model/train',
    controller.trainModel.bind(controller)
  );

  // Retrain existing model
  router.post('/organizations/:organizationId/ml-model/retrain',
    controller.retrainModel.bind(controller)
  );

  // Get model metrics
  router.get('/organizations/:organizationId/ml-model/metrics',
    controller.getModelMetrics.bind(controller)
  );

  // Get model status
  router.get('/organizations/:organizationId/ml-model/status',
    controller.getModelStatus.bind(controller)
  );

  // Create training dataset
  router.post('/organizations/:organizationId/ml-model/create-dataset',
    controller.createTrainingDataset.bind(controller)
  );

  return router;
}

export default createExpenseCategorizationRoutes;