import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { DuplicateDetectionController } from '../controllers/DuplicateDetectionController';

export function createDuplicateDetectionRoutes(em: EntityManager): Router {
  const router = Router();
  const controller = new DuplicateDetectionController(em);

  // Detect duplicates for a single expense
  router.post('/expenses/:expenseId/detect-duplicates', 
    controller.detectDuplicates.bind(controller)
  );

  // Batch duplicate detection for multiple expenses
  router.post('/expenses/batch-detect-duplicates', 
    controller.batchDetectDuplicates.bind(controller)
  );

  // Create a duplicate cluster (group related duplicates)
  router.post('/duplicate-clusters', 
    controller.createDuplicateCluster.bind(controller)
  );

  // Resolve a duplicate cluster
  router.patch('/duplicate-clusters/:clusterId/resolve', 
    controller.resolveDuplicateCluster.bind(controller)
  );

  // Get duplicate detection insights and analytics
  router.get('/insights', 
    controller.getDuplicateInsights.bind(controller)
  );

  // Update duplicate detection configuration
  router.put('/config', 
    controller.updateDetectionConfig.bind(controller)
  );

  // Get current duplicate detection configuration
  router.get('/config', 
    controller.getDetectionConfig.bind(controller)
  );

  // Test specific detection methods
  router.post('/test-methods', 
    controller.testDetectionMethods.bind(controller)
  );

  return router;
}