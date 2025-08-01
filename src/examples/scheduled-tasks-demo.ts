/**
 * Scheduled Tasks Demo
 * 
 * This file demonstrates the scheduled task system implemented in task 12:
 * - Automatic bank synchronization scheduling
 * - Monitoring and alerting for failed sync operations
 * - Health checks and system monitoring
 * - Task management and configuration
 */

import { ScheduledTaskService } from '../services/ScheduledTaskService';
import { SyncMonitoringService } from '../services/SyncMonitoringService';
import { BankService } from '../services/BankService';

// Mock EntityManager for demo purposes
const mockEM = {
  find: async () => [
    { id: 'conn-1', is_active: true, organization: { id: 'org-123' } },
    { id: 'conn-2', is_active: true, organization: { id: 'org-123' } },
    { id: 'conn-3', is_active: false, organization: { id: 'org-123' } }
  ],
  findOneOrFail: async (entity: any, criteria: any) => ({
    id: criteria.id || 'conn-1',
    organization: { id: 'org-123' },
    is_active: true
  }),
  persistAndFlush: async () => {}
} as any;

// Mock BankService for demo
const mockBankService = {
  syncTransactions: async (connectionId: string) => {
    // Simulate different outcomes
    if (connectionId === 'conn-fail') {
      throw new Error('Bank connection failed');
    }
    
    // Simulate random success/failure for demo
    if (Math.random() < 0.8) {
      return {
        imported: Math.floor(Math.random() * 20) + 1,
        duplicates: Math.floor(Math.random() * 3)
      };
    } else {
      throw new Error('Temporary service unavailable');
    }
  }
} as any;

async function demonstrateScheduledTasks() {
  console.log('⏰ Aria Finance Core Accounting Engine - Scheduled Tasks Demo\n');

  // Initialize services
  const scheduledTaskService = new ScheduledTaskService(mockEM, mockBankService);
  const syncMonitoringService = new SyncMonitoringService(mockEM);

  try {
    // 1. Scheduled Task Service Demo
    console.log('1. Scheduled Task Service:');
    console.log('==========================');

    // Start the service
    scheduledTaskService.start();
    console.log('✅ Scheduled task service started');

    // Register a custom demo task
    let demoTaskRuns = 0;
    scheduledTaskService.registerTask(
      'demo-task',
      'Demo Task',
      '*/10 * * * * *', // Every 10 seconds for demo
      async () => {
        demoTaskRuns++;
        console.log(`   🔄 Demo task executed (run #${demoTaskRuns})`);
      },
      false // Don't enable immediately
    );

    // Show task statuses
    const taskStatuses = scheduledTaskService.getTaskStatuses();
    console.log(`📋 Registered tasks: ${taskStatuses.length}`);
    taskStatuses.forEach(task => {
      console.log(`   - ${task.name}: ${task.enabled ? 'ENABLED' : 'DISABLED'} (${task.schedule})`);
      console.log(`     Runs: ${task.runCount}, Failures: ${task.failureCount}`);
    });
    console.log();

    // 2. Bank Sync Scheduling Demo
    console.log('2. Bank Sync Scheduling:');
    console.log('========================');

    // Schedule different sync frequencies
    await scheduledTaskService.scheduleBankSync('conn-1', 'org-123', 'daily');
    await scheduledTaskService.scheduleBankSync('conn-2', 'org-123', 'weekly');
    await scheduledTaskService.scheduleBankSync('conn-3', 'org-123', 'manual');

    const syncJobs = scheduledTaskService.getSyncJobStatuses();
    console.log(`📅 Scheduled sync jobs: ${syncJobs.length}`);
    syncJobs.forEach(job => {
      console.log(`   - Connection ${job.connectionId}: ${job.frequency} (${job.enabled ? 'ACTIVE' : 'INACTIVE'})`);
      if (job.nextSync) {
        console.log(`     Next sync: ${job.nextSync.toISOString()}`);
      }
    });
    console.log();

    // 3. Sync Monitoring Demo
    console.log('3. Sync Monitoring:');
    console.log('==================');

    // Simulate sync operations with different outcomes
    const connections = ['conn-1', 'conn-2', 'conn-fail'];
    
    console.log('Simulating sync operations...');
    for (let i = 0; i < 10; i++) {
      const connectionId = connections[Math.floor(Math.random() * connections.length)];
      const startTime = Date.now();
      
      try {
        const result = await mockBankService.syncTransactions(connectionId);
        const duration = Date.now() - startTime;
        
        syncMonitoringService.recordSyncResult(
          connectionId,
          'org-123',
          true,
          duration,
          result.imported,
          result.duplicates
        );
        
        console.log(`   ✅ ${connectionId}: ${result.imported} imported, ${result.duplicates} duplicates (${duration}ms)`);
        
      } catch (error) {
        const duration = Date.now() - startTime;
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        
        syncMonitoringService.recordSyncResult(
          connectionId,
          'org-123',
          false,
          duration,
          0,
          0,
          errorMessage
        );
        
        console.log(`   ❌ ${connectionId}: ${errorMessage} (${duration}ms)`);
      }
      
      // Small delay between operations
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    console.log();

    // 4. Monitoring Metrics Demo
    console.log('4. Monitoring Metrics:');
    console.log('=====================');

    connections.forEach(connectionId => {
      const metrics = syncMonitoringService.getConnectionMetrics(connectionId);
      if (metrics) {
        console.log(`📊 Connection ${connectionId}:`);
        console.log(`   Total syncs: ${metrics.totalSyncs}`);
        console.log(`   Success rate: ${metrics.successRate.toFixed(1)}%`);
        console.log(`   Consecutive failures: ${metrics.consecutiveFailures}`);
        console.log(`   Average duration: ${Math.round(metrics.averageDuration)}ms`);
        console.log(`   Transactions imported: ${metrics.totalTransactionsImported}`);
        if (metrics.lastSuccessfulSync) {
          console.log(`   Last successful sync: ${metrics.lastSuccessfulSync.toISOString()}`);
        }
        console.log();
      }
    });

    // 5. Alerts Demo
    console.log('5. Alerts and Monitoring:');
    console.log('=========================');

    const alerts = syncMonitoringService.getActiveAlerts('org-123');
    console.log(`🚨 Active alerts: ${alerts.length}`);
    
    alerts.forEach(alert => {
      const severityIcon = {
        CRITICAL: '🔴',
        HIGH: '🟠',
        MEDIUM: '🟡',
        LOW: '🟢'
      }[alert.severity];
      
      console.log(`   ${severityIcon} ${alert.alertType} - ${alert.severity}`);
      console.log(`     Connection: ${alert.connectionId}`);
      console.log(`     Message: ${alert.message}`);
      console.log(`     Time: ${alert.timestamp.toISOString()}`);
      console.log();
    });

    // Acknowledge an alert if any exist
    if (alerts.length > 0) {
      const alertId = alerts[0].id;
      const acknowledged = syncMonitoringService.acknowledgeAlert(alertId, 'demo-user');
      if (acknowledged) {
        console.log(`✅ Acknowledged alert: ${alertId}`);
      }
    }

    // 6. Health Report Demo
    console.log('6. System Health Report:');
    console.log('========================');

    const healthReport = await syncMonitoringService.generateHealthReport('org-123');
    
    const healthIcon = {
      HEALTHY: '🟢',
      DEGRADED: '🟡',
      UNHEALTHY: '🔴'
    }[healthReport.overallHealth];
    
    console.log(`${healthIcon} Overall Health: ${healthReport.overallHealth}`);
    console.log(`📊 Connections: ${healthReport.totalConnections} total, ${healthReport.activeConnections} active`);
    console.log(`   - Healthy: ${healthReport.healthyConnections}`);
    console.log(`   - Degraded: ${healthReport.degradedConnections}`);
    console.log(`   - Unhealthy: ${healthReport.unhealthyConnections}`);
    
    if (healthReport.recommendations.length > 0) {
      console.log('💡 Recommendations:');
      healthReport.recommendations.forEach(rec => {
        console.log(`   - ${rec}`);
      });
    }
    console.log();

    // 7. Sync History Demo
    console.log('7. Sync History:');
    console.log('===============');

    connections.forEach(connectionId => {
      const history = syncMonitoringService.getSyncHistory(connectionId, 5);
      if (history.length > 0) {
        console.log(`📈 Recent sync history for ${connectionId}:`);
        history.forEach((record, index) => {
          const statusIcon = record.success ? '✅' : '❌';
          console.log(`   ${index + 1}. ${statusIcon} ${record.timestamp.toISOString()}`);
          console.log(`      Duration: ${record.duration}ms, Transactions: ${record.transactionCount}`);
          if (record.error) {
            console.log(`      Error: ${record.error}`);
          }
        });
        console.log();
      }
    });

    // 8. Export Data Demo
    console.log('8. Data Export:');
    console.log('==============');

    const exportData = syncMonitoringService.exportMonitoringData();
    console.log(`📤 Export Summary:`);
    console.log(`   Total connections: ${exportData.summary.totalConnections}`);
    console.log(`   Active alerts: ${exportData.summary.activeAlerts}`);
    console.log(`   Average success rate: ${exportData.summary.averageSuccessRate.toFixed(1)}%`);
    console.log(`   Total syncs today: ${exportData.summary.totalSyncsToday}`);
    console.log();

    // 9. Task Management Demo
    console.log('9. Task Management:');
    console.log('==================');

    // Enable the demo task
    scheduledTaskService.setTaskEnabled('demo-task', true);
    console.log('✅ Enabled demo task');

    // Wait a bit to see it run
    console.log('⏳ Waiting for demo task to execute...');
    await new Promise(resolve => setTimeout(resolve, 12000)); // Wait 12 seconds

    // Disable the demo task
    scheduledTaskService.setTaskEnabled('demo-task', false);
    console.log('⏸️  Disabled demo task');

    // Show updated task status
    const updatedTaskStatuses = scheduledTaskService.getTaskStatuses();
    const demoTask = updatedTaskStatuses.find(task => task.id === 'demo-task');
    if (demoTask) {
      console.log(`📊 Demo task stats: ${demoTask.runCount} runs, ${demoTask.failureCount} failures`);
      if (demoTask.lastRun) {
        console.log(`   Last run: ${demoTask.lastRun.toISOString()}`);
      }
    }
    console.log();

    // 10. Features Summary
    console.log('10. Scheduled Tasks Features Summary:');
    console.log('====================================');
    console.log('✅ Automatic bank synchronization scheduling');
    console.log('✅ Flexible sync frequencies (hourly, daily, weekly)');
    console.log('✅ Real-time sync monitoring and metrics');
    console.log('✅ Intelligent alerting for failures and delays');
    console.log('✅ Comprehensive health reporting');
    console.log('✅ Sync history tracking and analysis');
    console.log('✅ Task management and configuration');
    console.log('✅ Error handling with retry mechanisms');
    console.log('✅ Audit logging integration');
    console.log('✅ Data export for external monitoring');
    console.log();

    console.log('⏰ Scheduled tasks demo completed successfully!');

  } finally {
    // Clean up
    scheduledTaskService.stop();
    console.log('🛑 Scheduled task service stopped');
  }
}

// Run the demo if this file is executed directly
if (require.main === module) {
  demonstrateScheduledTasks().catch(console.error);
}

export { demonstrateScheduledTasks };