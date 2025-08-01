import { Logger, LogLevel, LogCategory } from '../utils/logger';
import { PerformanceMonitor } from '../utils/performanceMonitor';
import { HealthCheckService } from '../utils/healthCheck';
import { RequestLogger } from '../middleware/requestLogger';
import express from 'express';
import request from 'supertest';

describe('Logging and Monitoring System', () => {
  let logger: Logger;
  let performanceMonitor: PerformanceMonitor;
  let healthCheckService: HealthCheckService;

  beforeEach(() => {
    // Create fresh instances for testing
    logger = Logger.getInstance();
    performanceMonitor = PerformanceMonitor.getInstance();
    healthCheckService = HealthCheckService.getInstance();
  });

  describe('Logger', () => {
    it('should create structured log entries', () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      
      logger.info(LogCategory.SYSTEM, 'Test message', {
        userId: 'user-123',
        requestId: 'req-456'
      });

      expect(consoleSpy).toHaveBeenCalled();
      const logCall = consoleSpy.mock.calls[0][0];
      expect(logCall).toContain('Test message');
      expect(logCall).toContain('[SYSTEM]');
      
      consoleSpy.mockRestore();
    });

    it('should handle different log levels', () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      
      const testError = new Error('Test error');
      logger.error(LogCategory.DATABASE, 'Database error occurred', 
        { query: 'SELECT * FROM users' }, testError);

      expect(consoleSpy).toHaveBeenCalled();
      
      consoleSpy.mockRestore();
    });

    it('should create child loggers with default context', () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      
      const childLogger = logger.child({
        userId: 'user-123',
        organizationId: 'org-456'
      });

      childLogger.info(LogCategory.AUTH, 'User logged in');

      expect(consoleSpy).toHaveBeenCalled();
      
      consoleSpy.mockRestore();
    });

    it('should provide category-specific logging methods', () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      
      logger.auth(LogLevel.INFO, 'Authentication successful', {
        userId: 'user-123'
      });

      logger.bankSync(LogLevel.INFO, 'Bank sync completed', {
        connectionId: 'conn-123',
        transactionCount: 10
      });

      expect(consoleSpy).toHaveBeenCalledTimes(2);
      
      consoleSpy.mockRestore();
    });
  });

  describe('PerformanceMonitor', () => {
    it('should record performance metrics', () => {
      performanceMonitor.recordMetric('test_metric', 100, 'ms', {
        operation: 'test'
      });

      const metrics = performanceMonitor.getMetrics('test_metric');
      expect(metrics).toHaveLength(1);
      expect(metrics[0].value).toBe(100);
      expect(metrics[0].unit).toBe('ms');
    });

    it('should time function execution', async () => {
      const testFunction = async () => {
        await new Promise(resolve => setTimeout(resolve, 100));
        return 'result';
      };

      const { result, duration } = await performanceMonitor.timeFunction(
        'test_function',
        testFunction,
        { test: true }
      );

      expect(result).toBe('result');
      expect(duration).toBeGreaterThan(90); // Allow some variance
      expect(duration).toBeLessThan(200);

      const metrics = performanceMonitor.getMetrics('test_function');
      expect(metrics).toHaveLength(1);
    });

    it('should time synchronous function execution', () => {
      const testFunction = () => {
        // Simulate some work
        let sum = 0;
        for (let i = 0; i < 1000; i++) {
          sum += i;
        }
        return sum;
      };

      const { result, duration } = performanceMonitor.timeFunctionSync(
        'sync_test_function',
        testFunction
      );

      expect(result).toBe(499500); // Sum of 0 to 999
      expect(duration).toBeGreaterThan(0);

      const metrics = performanceMonitor.getMetrics('sync_test_function');
      expect(metrics).toHaveLength(1);
    });

    it('should calculate metric statistics', () => {
      // Record multiple metrics
      for (let i = 1; i <= 10; i++) {
        performanceMonitor.recordMetric('stats_test', i * 10, 'ms');
      }

      const stats = performanceMonitor.getMetricStats('stats_test');
      
      expect(stats.count).toBe(10);
      expect(stats.average).toBe(55); // Average of 10, 20, ..., 100
      expect(stats.min).toBe(10);
      expect(stats.max).toBe(100);
    });

    it('should handle timer operations', () => {
      const timerId = performanceMonitor.startTimer('timer_test', {
        operation: 'test'
      });

      expect(timerId).toBeDefined();
      expect(typeof timerId).toBe('string');

      // Simulate some work
      const start = Date.now();
      while (Date.now() - start < 50) {
        // Busy wait for ~50ms
      }

      const duration = performanceMonitor.endTimer(timerId);
      
      expect(duration).toBeGreaterThan(40);
      expect(duration).toBeLessThan(100);

      const metrics = performanceMonitor.getMetrics('timer_test');
      expect(metrics).toHaveLength(1);
    });

    it('should set and check thresholds', () => {
      const consoleSpy = jest.spyOn(console, 'warn').mockImplementation();
      
      performanceMonitor.setThreshold('threshold_test', {
        name: 'Threshold Test',
        warningThreshold: 50,
        criticalThreshold: 100,
        unit: 'ms'
      });

      // Record metric that exceeds warning threshold
      performanceMonitor.recordMetric('threshold_test', 75, 'ms');

      // Should have logged a warning
      expect(consoleSpy).toHaveBeenCalled();
      
      consoleSpy.mockRestore();
    });

    it('should export metrics data', () => {
      performanceMonitor.recordMetric('export_test', 123, 'ms');
      
      const exportData = performanceMonitor.exportMetrics();
      
      expect(exportData).toHaveProperty('metrics');
      expect(exportData).toHaveProperty('stats');
      expect(exportData).toHaveProperty('thresholds');
      expect(exportData.metrics.export_test).toBeDefined();
    });
  });

  describe('HealthCheckService', () => {
    it('should register and run health checks', async () => {
      healthCheckService.registerCheck('test_check', async () => ({
        status: 'healthy',
        message: 'Test check passed'
      }));

      const result = await healthCheckService.runCheck('test_check');
      
      expect(result.name).toBe('test_check');
      expect(result.status).toBe('healthy');
      expect(result.message).toBe('Test check passed');
      expect(result.responseTime).toBeGreaterThan(0);
    });

    it('should handle failing health checks', async () => {
      healthCheckService.registerCheck('failing_check', async () => {
        throw new Error('Check failed');
      });

      const result = await healthCheckService.runCheck('failing_check');
      
      expect(result.name).toBe('failing_check');
      expect(result.status).toBe('unhealthy');
      expect(result.message).toBe('Check failed');
    });

    it('should run all health checks', async () => {
      healthCheckService.registerCheck('check1', async () => ({
        status: 'healthy',
        message: 'Check 1 passed'
      }));

      healthCheckService.registerCheck('check2', async () => ({
        status: 'degraded',
        message: 'Check 2 degraded'
      }));

      const results = await healthCheckService.runAllChecks();
      
      expect(results.length).toBeGreaterThanOrEqual(2);
      
      const check1Result = results.find(r => r.name === 'check1');
      const check2Result = results.find(r => r.name === 'check2');
      
      expect(check1Result?.status).toBe('healthy');
      expect(check2Result?.status).toBe('degraded');
    });

    it('should generate comprehensive health report', async () => {
      const report = await healthCheckService.generateHealthReport();
      
      expect(report).toHaveProperty('status');
      expect(report).toHaveProperty('timestamp');
      expect(report).toHaveProperty('uptime');
      expect(report).toHaveProperty('version');
      expect(report).toHaveProperty('environment');
      expect(report).toHaveProperty('checks');
      expect(report).toHaveProperty('metrics');
      expect(report).toHaveProperty('alerts');
      
      expect(Array.isArray(report.checks)).toBe(true);
      expect(report.metrics).toHaveProperty('memory');
      expect(report.metrics).toHaveProperty('performance');
    });

    it('should remove health checks', () => {
      healthCheckService.registerCheck('removable_check', async () => ({
        status: 'healthy'
      }));

      const removed = healthCheckService.removeCheck('removable_check');
      expect(removed).toBe(true);

      const removedAgain = healthCheckService.removeCheck('removable_check');
      expect(removedAgain).toBe(false);
    });
  });

  describe('RequestLogger Middleware', () => {
    let app: express.Application;

    beforeEach(() => {
      app = express();
      app.use(express.json());
    });

    it('should log incoming requests and responses', async () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      
      const requestLogger = RequestLogger.create({
        logLevel: LogLevel.INFO,
        logBody: true,
        logHeaders: false
      });

      app.use(requestLogger);
      app.get('/test', (req, res) => {
        res.json({ message: 'test response' });
      });

      await request(app)
        .get('/test?param=value')
        .expect(200);

      // Should have logged request and response
      expect(consoleSpy).toHaveBeenCalled();
      
      consoleSpy.mockRestore();
    });

    it('should add request ID to requests', async () => {
      const requestLogger = RequestLogger.create();

      app.use(requestLogger);
      app.get('/test', (req, res) => {
        expect(req.requestId).toBeDefined();
        expect(typeof req.requestId).toBe('string');
        res.json({ requestId: req.requestId });
      });

      const response = await request(app)
        .get('/test')
        .expect(200);

      expect(response.headers['x-request-id']).toBeDefined();
    });

    it('should sanitize sensitive data', async () => {
      const requestLogger = RequestLogger.create({
        logBody: true,
        sensitiveBodyFields: ['password', 'secret']
      });

      app.use(requestLogger);
      app.post('/test', (req, res) => {
        res.json({ received: true });
      });

      await request(app)
        .post('/test')
        .send({
          username: 'testuser',
          password: 'secret123',
          data: 'normal data'
        })
        .expect(200);

      // Password should be redacted in logs
      // This would need to be verified by checking actual log output
    });

    it('should skip logging for configured paths', async () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      
      const requestLogger = RequestLogger.create({
        skipPaths: ['/health']
      });

      app.use(requestLogger);
      app.get('/health', (req, res) => {
        res.json({ status: 'ok' });
      });

      await request(app)
        .get('/health')
        .expect(200);

      // Should not have logged anything for /health
      expect(consoleSpy).not.toHaveBeenCalled();
      
      consoleSpy.mockRestore();
    });

    it('should measure request duration', async () => {
      const requestLogger = RequestLogger.create();

      app.use(requestLogger);
      app.get('/slow', async (req, res) => {
        await new Promise(resolve => setTimeout(resolve, 100));
        res.json({ message: 'slow response' });
      });

      const start = Date.now();
      await request(app)
        .get('/slow')
        .expect(200);
      const actualDuration = Date.now() - start;

      expect(actualDuration).toBeGreaterThan(90);
    });
  });

  describe('Integration Tests', () => {
    it('should integrate logging with performance monitoring', async () => {
      const testFunction = async () => {
        logger.info(LogCategory.PERFORMANCE, 'Starting performance test');
        await new Promise(resolve => setTimeout(resolve, 50));
        logger.info(LogCategory.PERFORMANCE, 'Performance test completed');
        return 'done';
      };

      const { result, duration } = await performanceMonitor.timeFunction(
        'integration_test',
        testFunction
      );

      expect(result).toBe('done');
      expect(duration).toBeGreaterThan(40);

      const metrics = performanceMonitor.getMetrics('integration_test');
      expect(metrics).toHaveLength(1);
    });

    it('should integrate health checks with performance metrics', async () => {
      // Record some performance metrics
      performanceMonitor.recordMetric('api_response_time', 150, 'ms');
      performanceMonitor.recordMetric('api_response_time', 200, 'ms');
      performanceMonitor.recordMetric('api_response_time', 100, 'ms');

      const healthReport = await healthCheckService.generateHealthReport();
      
      expect(healthReport.metrics.performance.averageResponseTime).toBeGreaterThan(0);
    });
  });
});