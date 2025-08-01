import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ScheduledTaskService } from '../services/ScheduledTaskService';
import { SyncMonitoringService } from '../services/SyncMonitoringService';
import { BankService } from '../services/BankService';
import { ValidationError, AuthorizationError, NotFoundError, ErrorCode } from '../errors/CustomErrors';
import { asyncHandler } from '../middleware/errorHandler';
import { AuditLogger } from '../utils/auditLogger';

export class ScheduledTaskController {
  constructor(
    private em: EntityManager,
    private scheduledTaskService: ScheduledTaskService,
    private syncMonitoringService: SyncMonitoringService,
    private bankService: BankService
  ) {}

  /**
   * Get status of all scheduled tasks
   */
  getTaskStatuses = asyncHandler(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const organization = (req as any).organization;

    // Only admins can view task statuses
    if (user.role !== 'admin') {
      throw new AuthorizationError(
        'Only administrators can view scheduled task statuses',
        { userId: user.id, role: user.role }
      );
    }

    const taskStatuses = this.scheduledTaskService.getTaskStatuses();
    const syncJobStatuses = this.scheduledTaskService.getSyncJobStatuses();

    await AuditLogger.logDataAccess(
      user.id,
      organization.id,
      'scheduled_tasks',
      'all',
      'read',
      true,
      req.ip
    );

    res.json({
      tasks: taskStatuses,
      syncJobs: syncJobStatuses,
      timestamp: new Date().toISOString()
    });
  });

  /**
   * Enable or disable a scheduled task
   */
  setTaskEnabled = asyncHandler(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const organization = (req as any).organization;
    const { taskId } = req.params;
    const { enabled } = req.body;

    // Only admins can modify task settings
    if (user.role !== 'admin') {
      throw new AuthorizationError(
        'Only administrators can modify scheduled tasks',
        { userId: user.id, role: user.role }
      );
    }

    if (typeof enabled !== 'boolean') {
      throw new ValidationError(
        'enabled field must be a boolean',
        { provided: typeof enabled }
      );
    }

    try {
      this.scheduledTaskService.setTaskEnabled(taskId, enabled);

      await AuditLogger.logDataAccess(
        user.id,
        organization.id,
        'scheduled_task',
        taskId,
        'update',
        true,
        req.ip,
        `Task ${enabled ? 'enabled' : 'disabled'}`
      );

      res.json({
        success: true,
        message: `Task ${taskId} ${enabled ? 'enabled' : 'disabled'}`,
        taskId,
        enabled
      });

    } catch (error) {
      throw new NotFoundError(
        `Task ${taskId} not found`,
        { taskId }
      );
    }
  });

  /**
   * Schedule bank synchronization for a connection
   */
  scheduleBankSync = asyncHandler(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const organization = (req as any).organization;
    const { connectionId } = req.params;
    const { frequency } = req.body;

    // Validate frequency
    const validFrequencies = ['hourly', 'daily', 'weekly', 'manual'];
    if (!validFrequencies.includes(frequency)) {
      throw new ValidationError(
        'Invalid frequency. Must be one of: hourly, daily, weekly, manual',
        { provided: frequency, valid: validFrequencies }
      );
    }

    // Schedule the sync
    await this.bankService.scheduleSync(connectionId, frequency, this.scheduledTaskService);

    await AuditLogger.logDataAccess(
      user.id,
      organization.id,
      'bank_connection',
      connectionId,
      'update',
      true,
      req.ip,
      `Scheduled ${frequency} sync`
    );

    res.json({
      success: true,
      message: `Scheduled ${frequency} sync for connection ${connectionId}`,
      connectionId,
      frequency
    });
  });

  /**
   * Trigger manual sync for a connection
   */
  triggerManualSync = asyncHandler(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const organization = (req as any).organization;
    const { connectionId } = req.params;

    console.log(`🔄 Manual sync triggered for connection ${connectionId} by user ${user.id}`);

    const startTime = Date.now();
    
    try {
      const result = await this.bankService.syncTransactions(connectionId);
      const duration = Date.now() - startTime;

      // Record the sync result in monitoring
      this.syncMonitoringService.recordSyncResult(
        connectionId,
        organization.id,
        true,
        duration,
        result.imported,
        result.duplicates
      );

      await AuditLogger.logDataAccess(
        user.id,
        organization.id,
        'bank_transaction',
        connectionId,
        'create',
        true,
        req.ip,
        `Manual sync: ${result.imported} imported, ${result.duplicates} duplicates`
      );

      res.json({
        success: true,
        message: 'Manual sync completed successfully',
        result: {
          connectionId,
          imported: result.imported,
          duplicates: result.duplicates,
          duration
        }
      });

    } catch (error) {
      const duration = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      // Record the failed sync in monitoring
      this.syncMonitoringService.recordSyncResult(
        connectionId,
        organization.id,
        false,
        duration,
        0,
        0,
        errorMessage
      );

      await AuditLogger.logDataAccess(
        user.id,
        organization.id,
        'bank_transaction',
        connectionId,
        'create',
        false,
        req.ip,
        errorMessage
      );

      throw error;
    }
  });

  /**
   * Get sync monitoring alerts
   */
  getSyncAlerts = asyncHandler(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const organization = (req as any).organization;

    const alerts = this.syncMonitoringService.getActiveAlerts(organization.id);

    await AuditLogger.logDataAccess(
      user.id,
      organization.id,
      'sync_alerts',
      'all',
      'read',
      true,
      req.ip
    );

    res.json({
      alerts,
      count: alerts.length,
      timestamp: new Date().toISOString()
    });
  });

  /**
   * Acknowledge a sync alert
   */
  acknowledgeSyncAlert = asyncHandler(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const organization = (req as any).organization;
    const { alertId } = req.params;

    const success = this.syncMonitoringService.acknowledgeAlert(alertId, user.id);

    if (!success) {
      throw new NotFoundError(
        `Alert ${alertId} not found`,
        { alertId }
      );
    }

    await AuditLogger.logDataAccess(
      user.id,
      organization.id,
      'sync_alert',
      alertId,
      'update',
      true,
      req.ip,
      'Alert acknowledged'
    );

    res.json({
      success: true,
      message: 'Alert acknowledged successfully',
      alertId,
      acknowledgedBy: user.id,
      acknowledgedAt: new Date().toISOString()
    });
  });

  /**
   * Get sync metrics for connections
   */
  getSyncMetrics = asyncHandler(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const organization = (req as any).organization;
    const { connectionId } = req.params;

    let metrics;
    
    if (connectionId) {
      metrics = this.syncMonitoringService.getConnectionMetrics(connectionId);
      if (!metrics) {
        throw new NotFoundError(
          `No metrics found for connection ${connectionId}`,
          { connectionId }
        );
      }
    } else {
      metrics = this.syncMonitoringService.getOrganizationMetrics(organization.id);
    }

    await AuditLogger.logDataAccess(
      user.id,
      organization.id,
      'sync_metrics',
      connectionId || 'all',
      'read',
      true,
      req.ip
    );

    res.json({
      metrics,
      timestamp: new Date().toISOString()
    });
  });

  /**
   * Get comprehensive sync health report
   */
  getSyncHealthReport = asyncHandler(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const organization = (req as any).organization;

    const healthReport = await this.syncMonitoringService.generateHealthReport(organization.id);

    await AuditLogger.logDataAccess(
      user.id,
      organization.id,
      'sync_health_report',
      'all',
      'read',
      true,
      req.ip
    );

    res.json({
      healthReport,
      timestamp: new Date().toISOString()
    });
  });

  /**
   * Get sync history for a connection
   */
  getSyncHistory = asyncHandler(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const organization = (req as any).organization;
    const { connectionId } = req.params;
    const { limit = 50 } = req.query;

    const history = this.syncMonitoringService.getSyncHistory(
      connectionId, 
      parseInt(limit as string)
    );

    await AuditLogger.logDataAccess(
      user.id,
      organization.id,
      'sync_history',
      connectionId,
      'read',
      true,
      req.ip
    );

    res.json({
      connectionId,
      history,
      count: history.length,
      timestamp: new Date().toISOString()
    });
  });

  /**
   * Remove scheduled sync for a connection
   */
  removeSyncSchedule = asyncHandler(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const organization = (req as any).organization;
    const { connectionId } = req.params;

    // Only admins can remove sync schedules
    if (user.role !== 'admin') {
      throw new AuthorizationError(
        'Only administrators can remove sync schedules',
        { userId: user.id, role: user.role }
      );
    }

    this.scheduledTaskService.removeSyncJob(connectionId);

    await AuditLogger.logDataAccess(
      user.id,
      organization.id,
      'bank_connection',
      connectionId,
      'update',
      true,
      req.ip,
      'Sync schedule removed'
    );

    res.json({
      success: true,
      message: `Sync schedule removed for connection ${connectionId}`,
      connectionId
    });
  });
}