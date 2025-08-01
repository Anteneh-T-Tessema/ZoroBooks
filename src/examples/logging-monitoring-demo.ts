/**
 * Logging and Monitoring Demo
 * 
 * This file demonstrates the comprehensive logging and monitoring system implemented in task 13:
 * - Structured logging with Winston
 * - Performance monitoring and metrics
 * - Health check system
 * - Request logging and correlation
 * - System resource monitoring
 */

import { logger, LogCategory, LogLevel } from '../utils/logger';
import { performanceMonitor } from '../utils/performanceMonitor';
import { healthCheckService } from '../utils/healthCheck';

async function demonstrateLoggingAndMonitoring() {
  console.log('📊 Aria Finance Core Accounting Engine - Logging & Monitoring Demo\n');

  // 1. Structured Logging Demo
  console.log('1. Structured Logging:');
  console.log('======================');

  // Basic logging with different levels and categories
  logger.info(LogCategory.SYSTEM, 'Application started successfully', {
    version: '1.0.0',
    environment: 'demo',
    nodeVersion: process.version
  });

  logger.auth(LogLevel.INFO, 'User authentication attempt', {
    userId: 'user-123',
    email: 'demo@example.com',
    ipAddress: '192.168.1.100',
    userAgent: 'Mozilla/5.0 Demo Browser'
  });

  logger.bankSync(LogLevel.INFO, 'Bank synchronization completed', {
    connectionId: 'conn-456',
    organizationId: 'org-789',
    transactionsImported: 25,
    duplicatesFound: 2,
    duration: 1500
  });

  logger.journal(LogLevel.INFO, 'Journal entry created', {
    entryId: 'entry-101',
    userId: 'user-123',
    organizationId: 'org-789',
    amount: 1250.50,
    accountsAffected: ['acc-001', 'acc-002']
  });

  // Error logging with stack trace
  try {
    throw new Error('Simulated database connection error');
  } catch (error) {
    logger.database(LogLevel.ERROR, 'Database operation failed', {
      operation: 'SELECT',
      table: 'bank_transactions',
      query: 'SELECT * FROM bank_transactions WHERE organization_id = ?'
    }, error as Error);
  }

  // Security event logging
  logger.security(LogLevel.WARN, 'Suspicious login attempt detected', {
    userId: 'unknown',
    ipAddress: '192.168.1.200',
    attempts: 5,
    timeWindow: '5 minutes'
  });

  console.log('✅ Structured logging examples completed\n');

  // 2. Child Logger Demo
  console.log('2. Child Logger with Context:');
  console.log('=============================');

  const userLogger = logger.child({
    userId: 'user-123',
    organizationId: 'org-789',
    sessionId: 'session-abc'
  });

  userLogger.info(LogCategory.AUTH, 'User logged in successfully');
  userLogger.info(LogCategory.ACCOUNTING, 'Accessed chart of accounts');
  userLogger.warn(LogCategory.SECURITY, 'Password change requested');

  console.log('✅ Child logger examples completed\n');

  // 3. Performance Monitoring Demo
  console.log('3. Performance Monitoring:');
  console.log('==========================');

  // Manual metric recording
  performanceMonitor.recordMetric('demo_metric', 150, 'ms', {
    operation: 'demo_operation',
    category: 'test'
  });

  // Timer-based measurement
  const timerId = performanceMonitor.startTimer('demo_timer', {
    operation: 'complex_calculation'
  });

  // Simulate some work
  await new Promise(resolve => setTimeout(resolve, 200));
  let result = 0;
  for (let i = 0; i < 1000000; i++) {
    result += Math.sqrt(i);
  }

  const duration = performanceMonitor.endTimer(timerId);
  console.log(`⏱️  Complex calculation completed in ${duration}ms`);

  // Function timing
  const { result: apiResult, duration: apiDuration } = await performanceMonitor.timeFunction(
    'api_simulation',
    async () => {
      // Simulate API call
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Simulate some processing
      const data = Array.from({ length: 1000 }, (_, i) => ({ id: i, value: Math.random() }));
      return data.filter(item => item.value > 0.5);
    },
    {
      endpoint: '/api/demo',
      method: 'GET'
    }
  );

  console.log(`🌐 API simulation completed: ${apiResult.length} items processed in ${apiDuration}ms`);

  // Synchronous function timing
  const { result: syncResult, duration: syncDuration } = performanceMonitor.timeFunctionSync(
    'sync_calculation',
    () => {
      let sum = 0;
      for (let i = 0; i < 100000; i++) {
        sum += i * Math.sin(i);
      }
      return sum;
    },
    { calculationType: 'trigonometric' }
  );

  console.log(`🧮 Sync calculation result: ${syncResult.toFixed(2)} (${syncDuration}ms)`);

  // Record system metrics
  performanceMonitor.recordSystemMetrics();

  console.log('✅ Performance monitoring examples completed\n');

  // 4. Performance Statistics Demo
  console.log('4. Performance Statistics:');
  console.log('==========================');

  // Add more metrics for statistics
  const metricNames = ['api_response_time', 'database_query_time', 'bank_sync_time'];
  
  for (const metricName of metricNames) {
    for (let i = 0; i < 10; i++) {
      const value = Math.random() * 1000 + 100; // 100-1100ms
      performanceMonitor.recordMetric(metricName, value, 'ms');
    }
  }

  // Display statistics
  metricNames.forEach(metricName => {
    const stats = performanceMonitor.getMetricStats(metricName);
    console.log(`📈 ${metricName}:`);
    console.log(`   Count: ${stats.count}`);
    console.log(`   Average: ${stats.average.toFixed(2)}ms`);
    console.log(`   Min: ${stats.min.toFixed(2)}ms`);
    console.log(`   Max: ${stats.max.toFixed(2)}ms`);
    console.log(`   P95: ${stats.p95.toFixed(2)}ms`);
    console.log(`   P99: ${stats.p99.toFixed(2)}ms`);
    console.log();
  });

  // 5. Health Check System Demo
  console.log('5. Health Check System:');
  console.log('=======================');

  // Register custom health checks
  healthCheckService.registerCheck('demo_service', async () => {
    // Simulate service check
    const isHealthy = Math.random() > 0.2; // 80% chance of being healthy
    
    if (isHealthy) {
      return {
        status: 'healthy',
        message: 'Demo service is operational',
        details: {
          connections: 5,
          responseTime: Math.round(Math.random() * 100 + 50)
        }
      };
    } else {
      return {
        status: 'degraded',
        message: 'Demo service experiencing issues',
        details: {
          connections: 2,
          errors: 3
        }
      };
    }
  });

  healthCheckService.registerCheck('external_api', async () => {
    // Simulate external API check
    const responses: Array<{
      status: 'healthy' | 'degraded' | 'unhealthy';
      message: string;
    }> = [
      { status: 'healthy', message: 'External API responding normally' },
      { status: 'degraded', message: 'External API slow response times' },
      { status: 'unhealthy', message: 'External API unreachable' }
    ];
    
    return responses[Math.floor(Math.random() * responses.length)];
  });

  // Run individual health checks
  console.log('Running individual health checks:');
  const demoServiceResult = await healthCheckService.runCheck('demo_service');
  console.log(`🏥 Demo Service: ${demoServiceResult.status.toUpperCase()} (${demoServiceResult.responseTime}ms)`);
  console.log(`   Message: ${demoServiceResult.message}`);

  const externalApiResult = await healthCheckService.runCheck('external_api');
  console.log(`🌐 External API: ${externalApiResult.status.toUpperCase()} (${externalApiResult.responseTime}ms)`);
  console.log(`   Message: ${externalApiResult.message}`);

  // Generate comprehensive health report
  console.log('\nGenerating comprehensive health report...');
  const healthReport = await healthCheckService.generateHealthReport();

  const statusIcon = {
    healthy: '🟢',
    degraded: '🟡',
    unhealthy: '🔴'
  }[healthReport.status];

  console.log(`\n${statusIcon} Overall System Health: ${healthReport.status.toUpperCase()}`);
  console.log(`📊 System Information:`);
  console.log(`   Version: ${healthReport.version}`);
  console.log(`   Environment: ${healthReport.environment}`);
  console.log(`   Uptime: ${Math.round(healthReport.uptime / 60)} minutes`);
  console.log(`   Memory: ${healthReport.metrics.memory.used}MB / ${healthReport.metrics.memory.total}MB (${healthReport.metrics.memory.percentage}%)`);
  console.log(`   Average Response Time: ${healthReport.metrics.performance.averageResponseTime}ms`);
  console.log(`   Error Rate: ${healthReport.metrics.performance.errorRate}%`);

  console.log(`\n🔍 Health Check Results (${healthReport.checks.length} checks):`);
  healthReport.checks.forEach(check => {
    const checkIcon = {
      healthy: '✅',
      degraded: '⚠️',
      unhealthy: '❌'
    }[check.status];
    
    console.log(`   ${checkIcon} ${check.name}: ${check.status.toUpperCase()} (${check.responseTime}ms)`);
    if (check.message) {
      console.log(`      ${check.message}`);
    }
  });

  if (healthReport.alerts.critical > 0 || healthReport.alerts.warning > 0) {
    console.log(`\n🚨 Alerts:`);
    console.log(`   Critical: ${healthReport.alerts.critical}`);
    console.log(`   Warning: ${healthReport.alerts.warning}`);
    console.log(`   Info: ${healthReport.alerts.info}`);
  }

  console.log('\n✅ Health check system demo completed\n');

  // 6. Performance Export Demo
  console.log('6. Performance Data Export:');
  console.log('===========================');

  const exportData = performanceMonitor.exportMetrics();
  
  console.log(`📤 Performance Export Summary:`);
  console.log(`   Metric Types: ${Object.keys(exportData.metrics).length}`);
  console.log(`   Total Data Points: ${Object.values(exportData.metrics).reduce((sum, metrics) => sum + metrics.length, 0)}`);
  console.log(`   Configured Thresholds: ${Object.keys(exportData.thresholds).length}`);

  console.log(`\n📊 Available Metrics:`);
  Object.entries(exportData.stats).forEach(([name, stats]) => {
    if (stats.count > 0) {
      console.log(`   - ${name}: ${stats.count} samples, avg ${stats.avg}ms`);
    }
  });

  console.log(`\n⚙️  Performance Thresholds:`);
  Object.entries(exportData.thresholds).forEach(([name, threshold]) => {
    console.log(`   - ${threshold.name}: warn>${threshold.warningThreshold}${threshold.unit}, critical>${threshold.criticalThreshold}${threshold.unit}`);
  });

  console.log('\n✅ Performance export demo completed\n');

  // 7. Logging Categories Demo
  console.log('7. Logging Categories:');
  console.log('=====================');

  const categories = Object.values(LogCategory);
  console.log(`📝 Available Log Categories (${categories.length}):`);
  categories.forEach(category => {
    console.log(`   - ${category}`);
  });

  const levels = Object.values(LogLevel);
  console.log(`\n📊 Available Log Levels (${levels.length}):`);
  levels.forEach(level => {
    console.log(`   - ${level.toUpperCase()}`);
  });

  // Demonstrate each category
  console.log(`\n🔍 Category Examples:`);
  logger.info(LogCategory.API, 'API request processed');
  logger.info(LogCategory.DATABASE, 'Database query executed');
  logger.info(LogCategory.SECURITY, 'Security check passed');
  logger.info(LogCategory.PERFORMANCE, 'Performance metric recorded');
  logger.info(LogCategory.AUDIT, 'Audit event logged');

  console.log('✅ Logging categories demo completed\n');

  // 8. Features Summary
  console.log('8. Logging & Monitoring Features Summary:');
  console.log('=========================================');
  console.log('✅ Structured logging with Winston');
  console.log('✅ Multiple log levels and categories');
  console.log('✅ Child loggers with default context');
  console.log('✅ File-based logging with rotation');
  console.log('✅ Performance monitoring and metrics');
  console.log('✅ Function timing and measurement');
  console.log('✅ System resource monitoring');
  console.log('✅ Performance thresholds and alerting');
  console.log('✅ Comprehensive health check system');
  console.log('✅ Health report generation');
  console.log('✅ Request logging and correlation');
  console.log('✅ Sensitive data sanitization');
  console.log('✅ Metrics export and analysis');
  console.log('✅ Integration with error handling');
  console.log('✅ Production-ready configuration');
  console.log();

  console.log('📊 Logging and monitoring demo completed successfully!');

  // Cleanup
  healthCheckService.removeCheck('demo_service');
  healthCheckService.removeCheck('external_api');
}

// Run the demo if this file is executed directly
if (require.main === module) {
  demonstrateLoggingAndMonitoring().catch(console.error);
}

export { demonstrateLoggingAndMonitoring };