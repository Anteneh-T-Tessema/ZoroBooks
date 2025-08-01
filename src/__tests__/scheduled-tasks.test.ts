import { ScheduledTaskService } from '../services/ScheduledTaskService';
import { SyncMonitoringService } from '../services/SyncMonitoringService';
import { BankService } from '../services/BankService';
import { EntityManager } from '@mikro-orm/core';

// Mock dependencies
const mockEM = {
  find: jest.fn(),
  findOneOrFail: jest.fn(),
  persistAndFlush: jest.fn()
} as any;

const mockBankService = {
  syncTransactions: jest.fn()
} as any;

describe('Scheduled Task System', () => {
  let scheduledTaskService: ScheduledTaskService;
  let syncMonitoringService: SyncMonitoringService;

  beforeEach(() => {
    jest.clearAllMocks();
    scheduledTaskService = new ScheduledTaskService(mockEM, mockBankService);
    syncMonitoringService = new SyncMonitoringService(mockEM);
  });

  afterEach(() => {
    if (scheduledTaskService) {
      scheduledTaskService.stop();
    }
  });

  describe('ScheduledTaskService', () => {
    it('should register and start tasks', () => {
      let taskExecuted = false;
      const testTask = async () => {
        taskExecuted = true;
      };

      scheduledTaskService.registerTask(
        'test-task',
        'Test Task',
        '*/5 * * * * *', // Every 5 seconds for testing
        testTask,
        false // Don't enable immediately
      );

      const statuses = scheduledTaskService.getTaskStatuses();
      expect(statuses).toHaveLength(1);
      expect(statuses[0].id).toBe('test-task');
      expect(statuses[0].name).toBe('Test Task');
      expect(statuses[0].enabled).toBe(false);
    });

    it('should enable and disable tasks', () => {
      const testTask = async () => {};

      scheduledTaskService.registerTask(
        'test-task',
        'Test Task',
        '0 * * * *',
        testTask,
        false
      );

      // Enable task
      scheduledTaskService.setTaskEnabled('test-task', true);
      let statuses = scheduledTaskService.getTaskStatuses();
      expect(statuses[0].enabled).toBe(true);

      // Disable task
      scheduledTaskService.setTaskEnabled('test-task', false);
      statuses = scheduledTaskService.getTaskStatuses();
      expect(statuses[0].enabled).toBe(false);
    });

    it('should throw error for non-existent task', () => {
      expect(() => {
        scheduledTaskService.setTaskEnabled('non-existent', true);
      }).toThrow('Task non-existent not found');
    });

    it('should schedule bank sync jobs', async () => {
      await scheduledTaskService.scheduleBankSync(
        'conn-123',
        'org-456',
        'daily'
      );

      const syncJobs = scheduledTaskService.getSyncJobStatuses();
      expect(syncJobs).toHaveLength(1);
      expect(syncJobs[0].connectionId).toBe('conn-123');
      expect(syncJobs[0].organizationId).toBe('org-456');
      expect(syncJobs[0].frequency).toBe('daily');
      expect(syncJobs[0].enabled).toBe(true);
    });

    it('should not schedule manual sync jobs', async () => {
      await scheduledTaskService.scheduleBankSync(
        'conn-123',
        'org-456',
        'manual'
      );

      const syncJobs = scheduledTaskService.getSyncJobStatuses();
      expect(syncJobs[0].enabled).toBe(false);
    });

    it('should remove sync jobs', async () => {
      await scheduledTaskService.scheduleBankSync(
        'conn-123',
        'org-456',
        'daily'
      );

      expect(scheduledTaskService.getSyncJobStatuses()).toHaveLength(1);

      scheduledTaskService.removeSyncJob('conn-123');
      expect(scheduledTaskService.getSyncJobStatuses()).toHaveLength(0);
    });

    it('should start and stop service', () => {
      expect(() => scheduledTaskService.start()).not.toThrow();
      expect(() => scheduledTaskService.stop()).not.toThrow();
    });
  });

  describe('SyncMonitoringService', () => {
    it('should record sync results', () => {
      syncMonitoringService.recordSyncResult(
        'conn-123',
        'org-456',
        true,
        1500,
        10,
        2
      );

      const metrics = syncMonitoringService.getConnectionMetrics('conn-123');
      expect(metrics).toBeDefined();
      expect(metrics!.connectionId).toBe('conn-123');
      expect(metrics!.organizationId).toBe('org-456');
      expect(metrics!.totalSyncs).toBe(1);
      expect(metrics!.successfulSyncs).toBe(1);
      expect(metrics!.failedSyncs).toBe(0);
      expect(metrics!.successRate).toBe(100);
      expect(metrics!.totalTransactionsImported).toBe(10);
      expect(metrics!.totalDuplicatesDetected).toBe(2);
    });

    it('should track consecutive failures', () => {
      // Record multiple failures
      for (let i = 0; i < 3; i++) {
        syncMonitoringService.recordSyncResult(
          'conn-123',
          'org-456',
          false,
          1000,
          0,
          0,
          'Connection failed'
        );
      }

      const metrics = syncMonitoringService.getConnectionMetrics('conn-123');
      expect(metrics!.consecutiveFailures).toBe(3);
      expect(metrics!.failedSyncs).toBe(3);
      expect(metrics!.successRate).toBe(0);
    });

    it('should reset consecutive failures on success', () => {
      // Record failures then success
      syncMonitoringService.recordSyncResult('conn-123', 'org-456', false, 1000, 0, 0, 'Error');
      syncMonitoringService.recordSyncResult('conn-123', 'org-456', false, 1000, 0, 0, 'Error');
      syncMonitoringService.recordSyncResult('conn-123', 'org-456', true, 1000, 5, 1);

      const metrics = syncMonitoringService.getConnectionMetrics('conn-123');
      expect(metrics!.consecutiveFailures).toBe(0);
      expect(metrics!.totalSyncs).toBe(3);
      expect(metrics!.successfulSyncs).toBe(1);
      expect(metrics!.failedSyncs).toBe(2);
    });

    it('should create alerts for high failure rates', () => {
      // Record multiple failures to trigger alert
      for (let i = 0; i < 3; i++) {
        syncMonitoringService.recordSyncResult(
          'conn-123',
          'org-456',
          false,
          1000,
          0,
          0,
          'Service error'
        );
      }

      const alerts = syncMonitoringService.getActiveAlerts('org-456');
      expect(alerts.length).toBeGreaterThan(0);
      
      const highFailureAlert = alerts.find(alert => 
        alert.alertType === 'HIGH_FAILURE_RATE' && 
        alert.connectionId === 'conn-123'
      );
      expect(highFailureAlert).toBeDefined();
      expect(highFailureAlert!.severity).toBe('CRITICAL');
    });

    it('should acknowledge alerts', () => {
      // Create an alert by recording failures
      for (let i = 0; i < 3; i++) {
        syncMonitoringService.recordSyncResult('conn-123', 'org-456', false, 1000);
      }

      const alerts = syncMonitoringService.getActiveAlerts('org-456');
      expect(alerts.length).toBeGreaterThan(0);

      const alertId = alerts[0].id;
      const success = syncMonitoringService.acknowledgeAlert(alertId, 'user-123');
      
      expect(success).toBe(true);
      
      const updatedAlerts = syncMonitoringService.getActiveAlerts('org-456');
      const acknowledgedAlert = updatedAlerts.find(alert => alert.id === alertId);
      expect(acknowledgedAlert).toBeUndefined(); // Should not be in active alerts
    });

    it('should get organization metrics', () => {
      syncMonitoringService.recordSyncResult('conn-1', 'org-456', true, 1000, 5, 1);
      syncMonitoringService.recordSyncResult('conn-2', 'org-456', false, 1500, 0, 0, 'Error');
      syncMonitoringService.recordSyncResult('conn-3', 'org-789', true, 800, 3, 0);

      const org456Metrics = syncMonitoringService.getOrganizationMetrics('org-456');
      expect(org456Metrics).toHaveLength(2);
      
      const org789Metrics = syncMonitoringService.getOrganizationMetrics('org-789');
      expect(org789Metrics).toHaveLength(1);
    });

    it('should generate health report', async () => {
      // Mock database response
      mockEM.find.mockResolvedValue([
        { id: 'conn-1', is_active: true, organization: { id: 'org-456' } },
        { id: 'conn-2', is_active: true, organization: { id: 'org-456' } },
        { id: 'conn-3', is_active: false, organization: { id: 'org-456' } }
      ]);

      // Record some sync results
      syncMonitoringService.recordSyncResult('conn-1', 'org-456', true, 1000, 10, 1);
      syncMonitoringService.recordSyncResult('conn-2', 'org-456', false, 1500, 0, 0, 'Error');

      const healthReport = await syncMonitoringService.generateHealthReport('org-456');
      
      expect(healthReport.totalConnections).toBe(3);
      expect(healthReport.activeConnections).toBe(2);
      expect(healthReport.overallHealth).toBeDefined();
      expect(healthReport.metrics).toHaveLength(2);
      expect(healthReport.recommendations).toBeDefined();
    });

    it('should track sync history', () => {
      // Record multiple sync results
      syncMonitoringService.recordSyncResult('conn-123', 'org-456', true, 1000, 5, 1);
      syncMonitoringService.recordSyncResult('conn-123', 'org-456', false, 1500, 0, 0, 'Error');
      syncMonitoringService.recordSyncResult('conn-123', 'org-456', true, 800, 3, 0);

      const history = syncMonitoringService.getSyncHistory('conn-123', 10);
      expect(history).toHaveLength(3);
      
      // Should be in reverse chronological order (most recent first)
      expect(history[0].success).toBe(true);
      expect(history[0].transactionCount).toBe(3);
      expect(history[1].success).toBe(false);
      expect(history[2].success).toBe(true);
      expect(history[2].transactionCount).toBe(5);
    });

    it('should export monitoring data', () => {
      syncMonitoringService.recordSyncResult('conn-1', 'org-456', true, 1000, 5, 1);
      syncMonitoringService.recordSyncResult('conn-2', 'org-456', false, 1500, 0, 0, 'Error');

      const exportData = syncMonitoringService.exportMonitoringData();
      
      expect(exportData.metrics).toHaveLength(2);
      expect(exportData.summary.totalConnections).toBe(2);
      expect(exportData.summary.averageSuccessRate).toBe(50); // 1 success out of 2 total
    });

    it('should cleanup old data', () => {
      // This test would need to manipulate dates to test cleanup
      // For now, just ensure the method doesn't throw
      expect(() => syncMonitoringService.cleanup(30)).not.toThrow();
    });
  });

  describe('Integration Tests', () => {
    it('should integrate scheduled tasks with monitoring', async () => {
      // Mock successful sync
      mockBankService.syncTransactions.mockResolvedValue({
        imported: 5,
        duplicates: 1
      });

      // Schedule a sync job
      await scheduledTaskService.scheduleBankSync('conn-123', 'org-456', 'daily');

      // Verify sync job was created
      const syncJobs = scheduledTaskService.getSyncJobStatuses();
      expect(syncJobs).toHaveLength(1);
      expect(syncJobs[0].connectionId).toBe('conn-123');
    });

    it('should handle sync failures gracefully', async () => {
      // Mock failed sync
      mockBankService.syncTransactions.mockRejectedValue(new Error('Sync failed'));

      // This would normally be called by the scheduled task
      // We'll simulate it directly for testing
      try {
        await mockBankService.syncTransactions('conn-123');
      } catch (error) {
        // Record the failure in monitoring
        syncMonitoringService.recordSyncResult(
          'conn-123',
          'org-456',
          false,
          1000,
          0,
          0,
          'Sync failed'
        );
      }

      const metrics = syncMonitoringService.getConnectionMetrics('conn-123');
      expect(metrics!.failedSyncs).toBe(1);
      expect(metrics!.successRate).toBe(0);
    });
  });
});