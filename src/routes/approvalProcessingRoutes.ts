import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ApprovalProcessingController } from '../controllers/ApprovalProcessingController';

export function createApprovalProcessingRoutes(em: EntityManager): Router {
  const router = Router();
  const controller = new ApprovalProcessingController(em);

  // Start approval process
  router.post('/start', async (req, res) => {
    await controller.startApprovalProcess(req, res);
  });

  // Process approval actions
  router.post('/:instanceId/action', async (req, res) => {
    await controller.processApprovalAction(req, res);
  });

  // Bulk approval processing
  router.post('/bulk-action', async (req, res) => {
    await controller.processBulkApproval(req, res);
  });

  // Delegation
  router.post('/:instanceId/delegate', async (req, res) => {
    await controller.delegateApproval(req, res);
  });

  // Withdrawal
  router.post('/:instanceId/withdraw', async (req, res) => {
    await controller.withdrawApproval(req, res);
  });

  // Get approval instances
  router.get('/instances', async (req, res) => {
    await controller.getApprovalInstances(req, res);
  });

  router.get('/instances/:instanceId', async (req, res) => {
    await controller.getApprovalInstance(req, res);
  });

  // User-specific views
  router.get('/my-approvals', async (req, res) => {
    await controller.getMyApprovals(req, res);
  });

  router.get('/my-submissions', async (req, res) => {
    await controller.getMySubmissions(req, res);
  });

  // Statistics and analytics
  router.get('/stats', async (req, res) => {
    await controller.getApprovalStats(req, res);
  });

  return router;
}