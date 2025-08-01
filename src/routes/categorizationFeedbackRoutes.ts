import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { CategorizationFeedbackController } from '../controllers/CategorizationFeedbackController';

export function createCategorizationFeedbackRoutes(em: EntityManager): Router {
  const router = Router();
  const controller = new CategorizationFeedbackController(em);

  /**
   * Feedback Recording Routes
   */

  // Record categorization feedback
  router.post('/organizations/:organizationId/categorization/feedback',
    controller.recordFeedback.bind(controller)
  );

  /**
   * Analytics Routes
   */

  // Get feedback analytics
  router.get('/organizations/:organizationId/categorization/feedback/analytics',
    controller.getFeedbackAnalytics.bind(controller)
  );

  // Get feedback history
  router.get('/organizations/:organizationId/categorization/feedback/history',
    controller.getFeedbackHistory.bind(controller)
  );

  // Get feedback trends
  router.get('/organizations/:organizationId/categorization/feedback/trends',
    controller.getFeedbackTrends.bind(controller)
  );

  // Get model improvement metrics
  router.get('/organizations/:organizationId/categorization/feedback/improvement-metrics',
    controller.getModelImprovementMetrics.bind(controller)
  );

  /**
   * Learning Routes
   */

  // Trigger continuous learning
  router.post('/organizations/:organizationId/categorization/continuous-learning',
    controller.triggerContinuousLearning.bind(controller)
  );

  // Get learning patterns
  router.get('/organizations/:organizationId/categorization/learning-patterns',
    controller.getLearningPatterns.bind(controller)
  );

  // Get personalized suggestions for employee
  router.get('/organizations/:organizationId/employees/:employeeId/categorization/suggestions',
    controller.getPersonalizedSuggestions.bind(controller)
  );

  /**
   * Testing Routes
   */

  // Test anomaly detection
  router.post('/organizations/:organizationId/categorization/test-anomaly-detection',
    controller.testAnomalyDetection.bind(controller)
  );

  return router;
}

export default createCategorizationFeedbackRoutes;