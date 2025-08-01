import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ApprovalWorkflowController } from '../controllers/ApprovalWorkflowController';

export function createApprovalWorkflowRoutes(em: EntityManager): Router {
  const router = Router();
  const controller = new ApprovalWorkflowController(em);

  // Workflow CRUD operations
  router.post('/', async (req, res) => {
    await controller.createWorkflow(req, res);
  });

  router.get('/', async (req, res) => {
    await controller.getWorkflows(req, res);
  });

  router.get('/:workflowId', async (req, res) => {
    await controller.getWorkflow(req, res);
  });

  router.put('/:workflowId', async (req, res) => {
    await controller.updateWorkflow(req, res);
  });

  router.post('/:workflowId/activate', async (req, res) => {
    await controller.activateWorkflow(req, res);
  });

  router.post('/:workflowId/deactivate', async (req, res) => {
    await controller.deactivateWorkflow(req, res);
  });

  // Workflow discovery and matching
  router.post('/find-applicable', async (req, res) => {
    await controller.findApplicableWorkflow(req, res);
  });

  // Template operations
  router.get('/templates/list', async (req, res) => {
    await controller.getWorkflowTemplates(req, res);
  });

  router.post('/templates/:templateId/create', async (req, res) => {
    await controller.createWorkflowFromTemplate(req, res);
  });

  // Analytics and reporting
  router.get('/:workflowId/analytics', async (req, res) => {
    await controller.analyzeWorkflowPerformance(req, res);
  });

  return router;
}