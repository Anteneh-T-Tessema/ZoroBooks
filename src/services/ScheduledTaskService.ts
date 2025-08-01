import * as cron from 'node-cron';
import { EntityManager } from '@mikro-orm/core';
import { BankConnection, Organization } from '../models';
import { BankService, TransactionSyncResult } from './BankService';
import { AuditLogger } from '../utils/auditLogger';
import { ErrorMonitoring } from '../utils/errorMonitoring';
import { ExternalServiceError, ErrorCode, InternalError } from '../errors/CustomErrors';

export interface ScheduledTask {
  id: string;
  name: string;
  schedule: string; // Cron expression
  enabled: boolean;
  lastRun?: Date;
  nextRun?: Date;
  runCount: number;
  failureCount: number;
  lastError?: string;
  task: () => Promise<void>;
  cronJob?: cron.ScheduledTask;
}

export interface SyncJobConfig {
  connectionId: string;
  organizationId: string;
  frequency: 'hourly' | 'daily' | 'weekly' | 'manual';
  enabled: boolean;
  retryAttempts: number;
  lastSync?: Date;
  nextSync?: Date;
}

export interface SyncJobResult {
  connectionId: string;
  organizationId: string;
  success: boolean;
  transactionCount: number;
  duplicateCount: number;
  error?: string;
  duration: number;
  timestamp: Date;
}

/**
 * Scheduled Task Service for managing background jobs
 */
export class ScheduledTaskService {
  private tasks: Map<string, ScheduledTask> = new Map();
  private syncJobs: Map<string, SyncJobConfig> = new Map();
  private isRunning: boolean = false;

  constructor(
    private em: EntityManager,
    private bankService: BankService
  ) {}

  /**
   * Start the scheduled task service
   */
  start(): void {
    if (this.isRunning) {
      console.warn('ScheduledTaskService is already running');
      return;
    }

    this.isRunning = true;
    console.log('🕐 Starting Scheduled Task Service...');

    // Register default tasks
    this.registerDefaultTasks();

    // Start all enabled tasks
    this.startAllTasks();

    console.log(`✅ Scheduled Task Service started with ${this.tasks.size} tasks`);
  }

  /**
   * Stop the scheduled task service
   */
  stop(): void {
    if (!this.isRunning) {
      return;
    }

    console.log('🛑 Stopping Scheduled Task Service...');

    // Stop all cron jobs
    for (const task of this.tasks.values()) {
      if (task.cronJob) {
        task.cronJob.stop();
      }
    }

    this.isRunning = false;
    console.log('✅ Scheduled Task Service stopped');
  }

  /**
   * Register a scheduled task
   */
  registerTask(
    id: string,
    name: string,
    schedule: string,
    taskFunction: () => Promise<void>,
    enabled: boolean = true
  ): void {
    const task: ScheduledTask = {
      id,
      name,
      schedule,
      enabled,
      runCount: 0,
      failureCount: 0,
      task: taskFunction
    };

    this.tasks.set(id, task);

    if (this.isRunning && enabled) {
      this.startTask(id);
    }

    console.log(`📝 Registered task: ${name} (${schedule})`);
  }

  /**
   * Schedule bank synchronization for a connection
   */
  async scheduleBankSync(
    connectionId: string,
    organizationId: string,
    frequency: 'hourly' | 'daily' | 'weekly' | 'manual' = 'daily'
  ): Promise<void> {
    const syncConfig: SyncJobConfig = {
      connectionId,
      organizationId,
      frequency,
      enabled: frequency !== 'manual',
      retryAttempts: 3,
      lastSync: undefined,
      nextSync: frequency !== 'manual' ? this.calculateNextSync(frequency) : undefined
    };

    this.syncJobs.set(connectionId, syncConfig);

    if (frequency !== 'manual') {
      const cronExpression = this.getCronExpression(frequency);
      const taskId = `bank-sync-${connectionId}`;
      
      await this.registerTask(
        taskId,
        `Bank Sync - ${connectionId}`,
        cronExpression,
        () => this.executeBankSync(connectionId),
        true
      );

      console.log(`📅 Scheduled ${frequency} bank sync for connection ${connectionId}`);
    }

    // Log the scheduling event
    await AuditLogger.logDataAccess(
      'system',
      organizationId,
      'bank_connection',
      connectionId,
      'create',
      true,
      undefined,
      `Scheduled ${frequency} sync`
    );
  }

  /**
   * Execute bank synchronization for a specific connection
   */
  private async executeBankSync(connectionId: string): Promise<void> {
    const startTime = Date.now();
    let result: SyncJobResult;

    try {
      const syncConfig = this.syncJobs.get(connectionId);
      if (!syncConfig || !syncConfig.enabled) {
        console.log(`⏭️  Skipping disabled sync for connection ${connectionId}`);
        return;
      }

      console.log(`🔄 Starting bank sync for connection ${connectionId}...`);

      // Perform the sync with retry logic
      const syncResult = await this.bankService.syncTransactions(connectionId, {});

      const duration = Date.now() - startTime;
      result = {
        connectionId,
        organizationId: syncConfig.organizationId,
        success: true,
        transactionCount: syncResult.imported,
        duplicateCount: syncResult.duplicates,
        duration,
        timestamp: new Date()
      };

      // Update sync config
      syncConfig.lastSync = new Date();
      syncConfig.nextSync = syncConfig.frequency !== 'manual' ? this.calculateNextSync(syncConfig.frequency) : undefined;

      console.log(`✅ Bank sync completed for ${connectionId}: ${syncResult.imported} imported, ${syncResult.duplicates} duplicates (${duration}ms)`);

      // Log successful sync
      await AuditLogger.logDataAccess(
        'system',
        syncConfig.organizationId,
        'bank_transaction',
        connectionId,
        'create',
        true,
        undefined,
        `Sync completed: ${syncResult.imported} transactions`
      );

    } catch (error) {
      const duration = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      result = {
        connectionId,
        organizationId: this.syncJobs.get(connectionId)?.organizationId || 'unknown',
        success: false,
        transactionCount: 0,
        duplicateCount: 0,
        error: errorMessage,
        duration,
        timestamp: new Date()
      };

      console.error(`❌ Bank sync failed for ${connectionId}: ${errorMessage}`);

      // Record error for monitoring
      ErrorMonitoring.recordError(
        new ExternalServiceError(
          `Bank sync failed for connection ${connectionId}`,
          { connectionId, error: errorMessage },
          ErrorCode.BANK_CONNECTION_FAILED
        )
      );

      // Log failed sync
      await AuditLogger.logDataAccess(
        'system',
        result.organizationId,
        'bank_transaction',
        connectionId,
        'create',
        false,
        undefined,
        errorMessage
      );

      // Update failure count
      const task = this.tasks.get(`bank-sync-${connectionId}`);
      if (task) {
        task.failureCount++;
        task.lastError = errorMessage;
      }

      throw error;
    }
  }

  /**
   * Sync all active bank connections
   */
  private async syncAllBankConnections(): Promise<void> {
    console.log('🔄 Starting bulk bank synchronization...');

    try {
      const activeConnections = await this.em.find(BankConnection, {
        is_active: true
      }, { populate: ['organization'] });

      console.log(`Found ${activeConnections.length} active bank connections`);

      const results: SyncJobResult[] = [];
      let successCount = 0;
      let failureCount = 0;

      for (const connection of activeConnections) {
        try {
          await this.executeBankSync(connection.id);
          successCount++;
        } catch (error) {
          failureCount++;
          console.error(`Failed to sync connection ${connection.id}:`, error);
        }
      }

      console.log(`✅ Bulk sync completed: ${successCount} successful, ${failureCount} failed`);

    } catch (error) {
      console.error('❌ Bulk bank synchronization failed:', error);
      throw new InternalError(
        'Bulk bank synchronization failed',
        { error: error instanceof Error ? error.message : 'Unknown error' }
      );
    }
  }

  /**
   * Clean up old sync logs and data
   */
  private async cleanupOldData(): Promise<void> {
    console.log('🧹 Starting data cleanup...');

    try {
      // Clean up old error records
      ErrorMonitoring.clearOldErrors(7 * 24 * 60 * 60 * 1000); // 7 days

      // Clean up old audit logs (if implemented in database)
      // This would be implemented when audit logs are stored in database

      console.log('✅ Data cleanup completed');

    } catch (error) {
      console.error('❌ Data cleanup failed:', error);
    }
  }

  /**
   * Health check for scheduled tasks
   */
  private async performHealthCheck(): Promise<void> {
    console.log('🏥 Performing scheduled task health check...');

    try {
      const taskStatuses = this.getTaskStatuses();
      const failedTasks = taskStatuses.filter(task => task.failureCount > 5);

      if (failedTasks.length > 0) {
        console.warn(`⚠️  Found ${failedTasks.length} tasks with high failure rates`);
        
        // Log health check warning
        await AuditLogger.logSecurityEvent(
          'system',
          'health_check_warning',
          { failedTasks: failedTasks.map(t => t.id) },
          undefined,
          false
        );
      }

      // Check memory usage
      const memoryUsage = process.memoryUsage();
      const heapUsedMB = memoryUsage.heapUsed / 1024 / 1024;

      if (heapUsedMB > 500) {
        console.warn(`⚠️  High memory usage: ${heapUsedMB.toFixed(2)}MB`);
      }

      console.log('✅ Health check completed');

    } catch (error) {
      console.error('❌ Health check failed:', error);
    }
  }

  /**
   * Register default scheduled tasks
   */
  private registerDefaultTasks(): void {
    // Daily bulk sync at 2 AM
    this.registerTask(
      'bulk-bank-sync',
      'Bulk Bank Synchronization',
      '0 2 * * *', // Daily at 2 AM
      () => this.syncAllBankConnections()
    );

    // Hourly health check
    this.registerTask(
      'health-check',
      'System Health Check',
      '0 * * * *', // Every hour
      () => this.performHealthCheck()
    );

    // Daily cleanup at 3 AM
    this.registerTask(
      'data-cleanup',
      'Data Cleanup',
      '0 3 * * *', // Daily at 3 AM
      () => this.cleanupOldData()
    );

    // Weekly comprehensive sync on Sundays at 1 AM
    this.registerTask(
      'weekly-comprehensive-sync',
      'Weekly Comprehensive Sync',
      '0 1 * * 0', // Sundays at 1 AM
      () => this.syncAllBankConnections()
    );
  }

  /**
   * Start all enabled tasks
   */
  private startAllTasks(): void {
    for (const [taskId, task] of this.tasks.entries()) {
      if (task.enabled) {
        this.startTask(taskId);
      }
    }
  }

  /**
   * Start a specific task
   */
  private startTask(taskId: string): void {
    const task = this.tasks.get(taskId);
    if (!task) {
      console.error(`Task ${taskId} not found`);
      return;
    }

    if (task.cronJob) {
      console.warn(`Task ${taskId} is already running`);
      return;
    }

    task.cronJob = cron.schedule(task.schedule, async () => {
      const startTime = Date.now();
      
      try {
        console.log(`🚀 Executing task: ${task.name}`);
        
        await task.task();
        
        task.runCount++;
        task.lastRun = new Date();
        
        const duration = Date.now() - startTime;
        console.log(`✅ Task completed: ${task.name} (${duration}ms)`);
        
      } catch (error) {
        task.failureCount++;
        task.lastError = error instanceof Error ? error.message : 'Unknown error';
        
        const duration = Date.now() - startTime;
        console.error(`❌ Task failed: ${task.name} (${duration}ms)`, error);
        
        // Record error for monitoring
        ErrorMonitoring.recordError(
          new InternalError(
            `Scheduled task failed: ${task.name}`,
            { taskId, error: task.lastError }
          )
        );
      }
    });

    // Start the cron job manually since we didn't use scheduled: false
    // task.cronJob.start();
    console.log(`▶️  Started task: ${task.name}`);
  }

  /**
   * Get cron expression for frequency
   */
  private getCronExpression(frequency: 'hourly' | 'daily' | 'weekly'): string {
    switch (frequency) {
      case 'hourly':
        return '0 * * * *'; // Every hour at minute 0
      case 'daily':
        return '0 6 * * *'; // Daily at 6 AM
      case 'weekly':
        return '0 6 * * 1'; // Weekly on Monday at 6 AM
      default:
        return '0 6 * * *'; // Default to daily
    }
  }

  /**
   * Calculate next sync time
   */
  private calculateNextSync(frequency: 'hourly' | 'daily' | 'weekly'): Date {
    const now = new Date();
    
    switch (frequency) {
      case 'hourly':
        return new Date(now.getTime() + 60 * 60 * 1000); // 1 hour
      case 'daily':
        return new Date(now.getTime() + 24 * 60 * 60 * 1000); // 1 day
      case 'weekly':
        return new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000); // 1 week
      default:
        return new Date(now.getTime() + 24 * 60 * 60 * 1000); // Default to 1 day
    }
  }

  /**
   * Get status of all tasks
   */
  getTaskStatuses(): Array<{
    id: string;
    name: string;
    enabled: boolean;
    schedule: string;
    runCount: number;
    failureCount: number;
    lastRun?: Date;
    lastError?: string;
    isRunning: boolean;
  }> {
    return Array.from(this.tasks.values()).map(task => ({
      id: task.id,
      name: task.name,
      enabled: task.enabled,
      schedule: task.schedule,
      runCount: task.runCount,
      failureCount: task.failureCount,
      lastRun: task.lastRun,
      lastError: task.lastError,
      isRunning: task.cronJob?.getStatus() === 'scheduled'
    }));
  }

  /**
   * Get sync job statuses
   */
  getSyncJobStatuses(): SyncJobConfig[] {
    return Array.from(this.syncJobs.values());
  }

  /**
   * Enable/disable a task
   */
  setTaskEnabled(taskId: string, enabled: boolean): void {
    const task = this.tasks.get(taskId);
    if (!task) {
      throw new Error(`Task ${taskId} not found`);
    }

    task.enabled = enabled;

    if (enabled && this.isRunning) {
      this.startTask(taskId);
    } else if (!enabled && task.cronJob) {
      task.cronJob.stop();
      task.cronJob = undefined;
    }

    console.log(`${enabled ? '▶️' : '⏸️'} Task ${task.name} ${enabled ? 'enabled' : 'disabled'}`);
  }

  /**
   * Remove a scheduled sync job
   */
  removeSyncJob(connectionId: string): void {
    this.syncJobs.delete(connectionId);
    
    const taskId = `bank-sync-${connectionId}`;
    const task = this.tasks.get(taskId);
    
    if (task) {
      if (task.cronJob) {
        task.cronJob.stop();
      }
      this.tasks.delete(taskId);
      console.log(`🗑️  Removed sync job for connection ${connectionId}`);
    }
  }
}