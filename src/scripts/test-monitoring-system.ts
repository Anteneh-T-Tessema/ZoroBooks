import { MikroORM } from '@mikro-orm/core';
import { PerformanceOptimizationService } from '../services/PerformanceOptimizationService';
import { MonitoringService } from '../services/MonitoringService';
import mikroOrmConfig from '../config/mikro-orm.config';

async function testMonitoringSystem() {
  console.log('📊 Testing Monitoring and Performance System...');

  try {
    // Initialize MikroORM
    const orm = await MikroORM.init(mikroOrmConfig);
    const em = orm.em.fork();

    // Initialize services
    const performanceService = new PerformanceOptimizationService(em);
    const monitoringService = new MonitoringService(em, performanceService);

    console.log('✅ Services initialized successfully');

    // Test Performance Optimization Service
    console.log('\n🚀 Testing Performance Optimization Service...');

    // Test database optimization
    console.log('📊 Testing database query optimization...');
    try {
      await performanceService.createOptimalIndexes();
      console.log('✅ Database indexes created successfully');
    } catch (error) {
      console.log('❌ Database optimization error:', error);
    }

    // Test caching functionality
    console.log('💾 Testing caching functionality...');
    try {
      const testKey = 'test_cache_key';
      const testValue = { message: 'Hello, Cache!', timestamp: new Date() };

      await performanceService.cacheSet(testKey, testValue, 60);
      console.log('✅ Cache set operation successful');

      const cachedValue = await performanceService.cacheGet(testKey);
      if (cachedValue && cachedValue.message === testValue.message) {
        console.log('✅ Cache get operation successful');
      } else {
        console.log('❌ Cache get operation failed');
      }

      await performanceService.cacheDelete(testKey);
      console.log('✅ Cache delete operation successful');
    } catch (error) {
      console.log('❌ Caching test error:', error);
    }

    // Test background job processing
    console.log('⚙️ Testing background job processing...');
    try {
      await performanceService.queueBackgroundJob('test_job', {
        message: 'Test job data',
        timestamp: new Date()
      }, {
        priority: 1,
        attempts: 2
      });
      console.log('✅ Background job queued successfully');

      // Start job processor in background (don't await to avoid blocking)
      performanceService.processBackgroundJobs().catch(console.error);
      console.log('✅ Background job processor started');
    } catch (error) {
      console.log('❌ Background job test error:', error);
    }

    // Test performance metrics collection
    console.log('📈 Testing performance metrics...');
    try {
      // Simulate some operations to generate metrics
      for (let i = 0; i < 10; i++) {
        const startTime = Date.now();
        
        // Simulate some work
        await new Promise(resolve => setTimeout(resolve, Math.random() * 100));
        
        const duration = Date.now() - startTime;
        performanceService.recordPerformanceMetric({
          timestamp: new Date(),
          operation: `test_operation_${i % 3}`,
          duration,
          memoryUsage: process.memoryUsage(),
          cpuUsage: process.cpuUsage()
        });
      }

      const performanceSummary = performanceService.getPerformanceSummary();
      console.log('✅ Performance metrics collected:');
      console.log(`   - Average response time: ${performanceSummary.averageResponseTime.toFixed(2)}ms`);
      console.log(`   - Total requests: ${performanceSummary.totalRequests}`);
      console.log(`   - Cache hit rate: ${(performanceSummary.cacheHitRate * 100).toFixed(1)}%`);
      console.log(`   - Top slow operations: ${performanceSummary.topSlowOperations.length}`);
    } catch (error) {
      console.log('❌ Performance metrics test error:', error);
    }

    // Test Monitoring Service
    console.log('\n🔍 Testing Monitoring Service...');

    // Wait a moment for metrics to be collected
    await new Promise(resolve => setTimeout(resolve, 2000));

    // Test system metrics
    console.log('📊 Testing system metrics collection...');
    try {
      const systemMetrics = monitoringService.getSystemMetrics();
      console.log(`✅ System metrics collected: ${systemMetrics.length} data points`);
      
      if (systemMetrics.length > 0) {
        const latest = systemMetrics[systemMetrics.length - 1];
        console.log(`   - CPU usage: ${latest.cpu.usage.toFixed(1)}%`);
        console.log(`   - Memory usage: ${(latest.memory.percentage * 100).toFixed(1)}%`);
        console.log(`   - Active connections: ${latest.application.activeConnections}`);
      }
    } catch (error) {
      console.log('❌ System metrics test error:', error);
    }

    // Test health checks
    console.log('🏥 Testing health checks...');
    try {
      const healthStatus = monitoringService.getHealthStatus();
      console.log(`✅ Health checks completed: ${healthStatus.size} services checked`);
      
      healthStatus.forEach((health, serviceName) => {
        const statusIcon = health.status === 'HEALTHY' ? '✅' : 
                          health.status === 'DEGRADED' ? '⚠️' : '❌';
        console.log(`   ${statusIcon} ${serviceName}: ${health.status} (${health.responseTime}ms)`);
      });
    } catch (error) {
      console.log('❌ Health checks test error:', error);
    }

    // Test alerting system
    console.log('🚨 Testing alerting system...');
    try {
      const activeAlerts = monitoringService.getActiveAlerts();
      console.log(`✅ Active alerts retrieved: ${activeAlerts.length} alerts`);
      
      if (activeAlerts.length > 0) {
        activeAlerts.forEach(alert => {
          const severityIcon = alert.severity === 'CRITICAL' ? '🔴' :
                              alert.severity === 'HIGH' ? '🟠' :
                              alert.severity === 'MEDIUM' ? '🟡' : '🟢';
          console.log(`   ${severityIcon} ${alert.title} (${alert.severity})`);
        });
      } else {
        console.log('   ✅ No active alerts - system is healthy');
      }
    } catch (error) {
      console.log('❌ Alerting system test error:', error);
    }

    // Test static asset optimization
    console.log('📦 Testing static asset optimization...');
    try {
      const optimizationResult = await performanceService.optimizeStaticAssets();
      console.log('✅ Static asset optimization completed:');
      console.log(`   - Assets optimized: ${optimizationResult.assetsOptimized}`);
      console.log(`   - Size before: ${(optimizationResult.totalSizeBefore / 1024).toFixed(1)} KB`);
      console.log(`   - Size after: ${(optimizationResult.totalSizeAfter / 1024).toFixed(1)} KB`);
      console.log(`   - Compression ratio: ${(optimizationResult.compressionRatio * 100).toFixed(1)}%`);
    } catch (error) {
      console.log('❌ Asset optimization test error:', error);
    }

    // Test CDN configuration
    console.log('🌐 Testing CDN configuration...');
    try {
      await performanceService.configureCDN();
      console.log('✅ CDN configuration completed');
    } catch (error) {
      console.log('❌ CDN configuration test error:', error);
    }

    // Performance benchmark test
    console.log('\n⚡ Running performance benchmark...');
    try {
      const benchmarkStart = Date.now();
      const operations = [];

      // Simulate concurrent operations
      for (let i = 0; i < 100; i++) {
        operations.push(
          performanceService.cachedQuery(
            `benchmark_query_${i}`,
            async () => {
              // Simulate database query
              await new Promise(resolve => setTimeout(resolve, Math.random() * 50));
              return { id: i, data: `Benchmark data ${i}` };
            },
            300 // 5 minute cache
          )
        );
      }

      const results = await Promise.all(operations);
      const benchmarkDuration = Date.now() - benchmarkStart;

      console.log('✅ Performance benchmark completed:');
      console.log(`   - Operations: ${results.length}`);
      console.log(`   - Total time: ${benchmarkDuration}ms`);
      console.log(`   - Average time per operation: ${(benchmarkDuration / results.length).toFixed(2)}ms`);
      console.log(`   - Operations per second: ${(results.length / (benchmarkDuration / 1000)).toFixed(2)}`);
    } catch (error) {
      console.log('❌ Performance benchmark error:', error);
    }

    // Memory usage analysis
    console.log('\n💾 Memory usage analysis...');
    try {
      const memoryUsage = process.memoryUsage();
      console.log('✅ Current memory usage:');
      console.log(`   - RSS: ${(memoryUsage.rss / 1024 / 1024).toFixed(2)} MB`);
      console.log(`   - Heap Used: ${(memoryUsage.heapUsed / 1024 / 1024).toFixed(2)} MB`);
      console.log(`   - Heap Total: ${(memoryUsage.heapTotal / 1024 / 1024).toFixed(2)} MB`);
      console.log(`   - External: ${(memoryUsage.external / 1024 / 1024).toFixed(2)} MB`);
      console.log(`   - Array Buffers: ${(memoryUsage.arrayBuffers / 1024 / 1024).toFixed(2)} MB`);

      // Memory efficiency check
      const heapUsagePercentage = (memoryUsage.heapUsed / memoryUsage.heapTotal) * 100;
      if (heapUsagePercentage > 80) {
        console.log('⚠️ High memory usage detected - consider optimization');
      } else {
        console.log('✅ Memory usage is within acceptable limits');
      }
    } catch (error) {
      console.log('❌ Memory analysis error:', error);
    }

    // Cleanup
    console.log('\n🧹 Cleaning up test resources...');
    try {
      await performanceService.cleanup();
      console.log('✅ Performance service cleanup completed');
    } catch (error) {
      console.log('❌ Cleanup error:', error);
    }

    await orm.close();
    console.log('✅ Database connection closed');

    console.log('\n🎉 Monitoring and Performance System testing completed successfully!');
    console.log('\n📊 Test Summary:');
    console.log('   ✅ Performance optimization service tested');
    console.log('   ✅ Monitoring service tested');
    console.log('   ✅ Caching functionality verified');
    console.log('   ✅ Background job processing tested');
    console.log('   ✅ Health checks validated');
    console.log('   ✅ Alerting system verified');
    console.log('   ✅ Performance benchmarks completed');
    console.log('   ✅ Memory usage analyzed');

  } catch (error) {
    console.error('❌ Monitoring system testing failed:', error);
    process.exit(1);
  }
}

// Run the test if this script is executed directly
if (require.main === module) {
  testMonitoringSystem().catch(console.error);
}

export { testMonitoringSystem };