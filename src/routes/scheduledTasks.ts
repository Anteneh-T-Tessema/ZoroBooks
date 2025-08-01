import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ScheduledTaskController } from '../controllers/ScheduledTaskController';
import { ScheduledTaskService } from '../services/ScheduledTaskService';
import { SyncMonitoringService } from '../services/SyncMonitoringService';
import { BankService } from '../services/BankService';
import { AuthMiddleware } from '../middleware/auth';
import { financialRateLimiter } from '../middleware/security';
import { body, param, query } from 'express-validator';

export function createScheduledTaskRoutes(
  em: EntityManager,
  scheduledTaskService: ScheduledTaskService,
  syncMonitoringService: SyncMonitoringService
): Router {
  const router = Router();
  const bankService = new BankService(em);
  const controller = new ScheduledTaskController(
    em,
    scheduledTaskService,
    syncMonitoringService,
    bankService
  );

  // Apply rate limiting and authentication to all routes
  router.use(financialRateLimiter);
  router.use(AuthMiddleware.authenticate);
  router.use(AuthMiddleware.enforceOrganizationIsolation);

  // Task management routes (admin only)
  router.get('/tasks', controller.getTaskStatuses);
  
  router.put('/tasks/:taskId/enabled',
    param('taskId').isString().notEmpty(),
    body('enabled').isBoolean(),
    controller.setTaskEnabled
  );

  // Bank sync scheduling routes
  router.post('/bank-sync/:connectionId/schedule',
    param('connectionId').isUUID(),
    body('frequency').isIn(['hourly', 'daily', 'weekly', 'manual']),
    controller.scheduleBankSync
  );

  router.post('/bank-sync/:connectionId/trigger',
    param('connectionId').isUUID(),
    controller.triggerManualSync
  );

  router.delete('/bank-sync/:connectionId/schedule',
    param('connectionId').isUUID(),
    controller.removeSyncSchedule
  );

  // Monitoring and alerting routes
  router.get('/alerts', controller.getSyncAlerts);
  
  router.put('/alerts/:alertId/acknowledge',
    param('alertId').isString().notEmpty(),
    controller.acknowledgeSyncAlert
  );

  // Metrics and reporting routes
  router.get('/metrics', controller.getSyncMetrics);
  
  router.get('/metrics/:connectionId',
    param('connectionId').isUUID(),
    controller.getSyncMetrics
  );

  router.get('/health-report', controller.getSyncHealthReport);

  router.get('/history/:connectionId',
    param('connectionId').isUUID(),
    query('limit').optional().isInt({ min: 1, max: 200 }),
    controller.getSyncHistory
  );

  return router;
}

// Validation middleware for scheduled task routes
export const ScheduledTaskValidation = {
  scheduleSync: [
    param('connectionId').isUUID().withMessage('Connection ID must be a valid UUID'),
    body('frequency')
      .isIn(['hourly', 'daily', 'weekly', 'manual'])
      .withMessage('Frequency must be one of: hourly, daily, weekly, manual')
  ],

  setTaskEnabled: [
    param('taskId').isString().notEmpty().withMessage('Task ID is required'),
    body('enabled').isBoolean().withMessage('enabled must be a boolean value')
  ],

  acknowledgeAlert: [
    param('alertId').isString().notEmpty().withMessage('Alert ID is required')
  ],

  getSyncHistory: [
    param('connectionId').isUUID().withMessage('Connection ID must be a valid UUID'),
    query('limit')
      .optional()
      .isInt({ min: 1, max: 200 })
      .withMessage('Limit must be between 1 and 200')
  ]
};