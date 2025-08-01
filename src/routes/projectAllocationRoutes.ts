import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ProjectAllocationController } from '../controllers/ProjectAllocationController';

export function createProjectAllocationRoutes(em: EntityManager): Router {
  const router = Router();
  const controller = new ProjectAllocationController(em);

  // Expense allocation
  router.post('/expenses/allocate', 
    controller.allocateExpense.bind(controller)
  );

  // Project management
  router.post('/projects', 
    controller.createProject.bind(controller)
  );

  router.get('/projects', 
    controller.getProjects.bind(controller)
  );

  // Cost center management
  router.post('/cost-centers', 
    controller.createCostCenter.bind(controller)
  );

  router.get('/cost-centers', 
    controller.getCostCenters.bind(controller)
  );

  // Allocation rules management
  router.post('/allocation-rules', 
    controller.createAllocationRule.bind(controller)
  );

  router.get('/allocation-rules', 
    controller.getAllocationRules.bind(controller)
  );

  // Budget limits management
  router.post('/budget-limits', 
    controller.createBudgetLimit.bind(controller)
  );

  router.get('/budget-limits', 
    controller.getBudgetLimits.bind(controller)
  );

  // Budget tracking and reporting
  router.get('/budget-tracking/:entityType/:entityId', 
    controller.getBudgetTrackingReport.bind(controller)
  );

  // Analytics and insights
  router.get('/analytics', 
    controller.getAllocationAnalytics.bind(controller)
  );

  return router;
}