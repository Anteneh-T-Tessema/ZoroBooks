import { logger, LogCategory, LogLevel } from './logger';
import { performanceMonitor } from './performanceMonitor';
import { ErrorMonitoring } from './errorMonitoring';

export interface HealthCheckResult {
  name: string;
  status: 'healthy' | 'degraded' | 'unhealthy';
  responseTime: number;
  message?: string;
  details?: any;
  timestamp: Date;
}

export interface SystemHealthReport {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: Date;
  uptime: number;
  version: string;
  environment: string;
  checks: HealthCheckResult[];
  metrics: {
    memory: {
      used: number;
      total: number;
      percentage: number;
    };
    cpu: {
      usage: number;
    };
    performance: {
      averageResponseTime: number;
      errorRate: number;
      requestsPerMinute: number;
    };
  };
  alerts: {
    critical: number;
    warning: number;
    info: number;
  };
}

export type HealthCheckFunction = () => Promise<{
  status: 'healthy' | 'degraded' | 'unhealthy';
  message?: string;
  details?: any;
}>;

/**
 * Comprehensive health check system
 */
export class HealthCheckService {
  private static instance: HealthCheckService;
  private checks: Map<string, HealthCheckFunction> = new Map();
  private lastResults: Map<string, HealthCheckResult> = new Map();
  private isRunning: boolean = false;

  private constructor() {
    this.registerDefaultChecks();
  }

  static getInstance(): HealthCheckService {
    if (!HealthCheckService.instance) {
      HealthCheckService.instance = new HealthCheckService();
    }
    return HealthCheckService.instance;
  }

  /**
   * Register a health check
   */
  registerCheck(name: string, checkFunction: HealthCheckFunction): void {
    this.checks.set(name, checkFunction);
    logger.info(LogCategory.SYSTEM, `Registered health check: ${name}`);
  }

  /**
   * Remove a health check
   */
  removeCheck(name: string): boolean {
    const removed = this.checks.delete(name);
    if (removed) {
      this.lastResults.delete(name);
      logger.info(LogCategory.SYSTEM, `Removed health check: ${name}`);
    }
    return removed;
  }

  /**
   * Run a specific health check
   */
  async runCheck(name: string): Promise<HealthCheckResult> {
    const checkFunction = this.checks.get(name);
    if (!checkFunction) {
      throw new Error(`Health check '${name}' not found`);
    }

    const startTime = Date.now();
    
    try {
      const result = await Promise.race([
        checkFunction(),
        new Promise<never>((_, reject) => 
          setTimeout(() => reject(new Error('Health check timeout')), 10000)
        )
      ]);

      const responseTime = Date.now() - startTime;
      
      const healthResult: HealthCheckResult = {
        name,
        status: result.status,
        responseTime,
        message: result.message,
        details: result.details,
        timestamp: new Date()
      };

      this.lastResults.set(name, healthResult);
      
      // Log health check result
      const logLevel = result.status === 'healthy' ? LogLevel.DEBUG : 
                      result.status === 'degraded' ? LogLevel.WARN : LogLevel.ERROR;
      
      logger.log(logLevel, LogCategory.SYSTEM, 
        `Health check ${name}: ${result.status}`, 
        { responseTime, status: result.status },
        undefined,
        { message: result.message, details: result.details }
      );

      return healthResult;

    } catch (error) {
      const responseTime = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      
      const healthResult: HealthCheckResult = {
        name,
        status: 'unhealthy',
        responseTime,
        message: errorMessage,
        timestamp: new Date()
      };

      this.lastResults.set(name, healthResult);
      
      logger.error(LogCategory.SYSTEM, 
        `Health check ${name} failed: ${errorMessage}`, 
        { responseTime },
        error as Error
      );

      return healthResult;
    }
  }

  /**
   * Run all health checks
   */
  async runAllChecks(): Promise<HealthCheckResult[]> {
    const checkNames = Array.from(this.checks.keys());
    const results = await Promise.allSettled(
      checkNames.map(name => this.runCheck(name))
    );

    return results.map((result, index) => {
      if (result.status === 'fulfilled') {
        return result.value;
      } else {
        return {
          name: checkNames[index],
          status: 'unhealthy' as const,
          responseTime: 0,
          message: result.reason?.message || 'Health check failed',
          timestamp: new Date()
        };
      }
    });
  }

  /**
   * Generate comprehensive system health report
   */
  async generateHealthReport(): Promise<SystemHealthReport> {
    const startTime = Date.now();
    
    // Run all health checks
    const checks = await this.runAllChecks();
    
    // Determine overall system status
    const hasUnhealthy = checks.some(check => check.status === 'unhealthy');
    const hasDegraded = checks.some(check => check.status === 'degraded');
    
    let overallStatus: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
    if (hasUnhealthy) {
      overallStatus = 'unhealthy';
    } else if (hasDegraded) {
      overallStatus = 'degraded';
    }

    // Get system metrics
    const memoryUsage = process.memoryUsage();
    const memoryUsedMB = Math.round(memoryUsage.heapUsed / 1024 / 1024);
    const memoryTotalMB = Math.round(memoryUsage.heapTotal / 1024 / 1024);
    const memoryPercentage = Math.round((memoryUsedMB / memoryTotalMB) * 100);

    // Get performance metrics
    const responseTimeStats = performanceMonitor.getMetricStats('api_response_time');
    const errorMetrics = ErrorMonitoring.getErrorMetrics();

    // Calculate requests per minute
    const requestMetrics = performanceMonitor.getMetrics('api_response_time', 60);
    const requestsPerMinute = requestMetrics.length;

    // Get alert counts (mock implementation - would integrate with actual alerting system)
    const alerts = {
      critical: errorMetrics.systemErrors,
      warning: Math.floor(errorMetrics.operationalErrors / 2),
      info: 0
    };

    const report: SystemHealthReport = {
      status: overallStatus,
      timestamp: new Date(),
      uptime: Math.round(process.uptime()),
      version: process.env.npm_package_version || '1.0.0',
      environment: process.env.NODE_ENV || 'development',
      checks,
      metrics: {
        memory: {
          used: memoryUsedMB,
          total: memoryTotalMB,
          percentage: memoryPercentage
        },
        cpu: {
          usage: 0 // Would be implemented with actual CPU monitoring
        },
        performance: {
          averageResponseTime: Math.round(responseTimeStats.average || 0),
          errorRate: errorMetrics.totalErrors > 0 ? 
            Math.round((errorMetrics.systemErrors / errorMetrics.totalErrors) * 100) : 0,
          requestsPerMinute
        }
      },
      alerts
    };

    // Log health report generation
    const duration = Date.now() - startTime;
    logger.info(LogCategory.SYSTEM, 
      `Generated health report: ${overallStatus}`, 
      { duration, checksRun: checks.length },
      {
        overallStatus,
        healthyChecks: checks.filter(c => c.status === 'healthy').length,
        degradedChecks: checks.filter(c => c.status === 'degraded').length,
        unhealthyChecks: checks.filter(c => c.status === 'unhealthy').length
      }
    );

    return report;
  }

  /**
   * Start periodic health checks
   */
  startPeriodicChecks(intervalMs: number = 60000): void {
    if (this.isRunning) {
      logger.warn(LogCategory.SYSTEM, 'Periodic health checks already running');
      return;
    }

    this.isRunning = true;
    
    const runChecks = async () => {
      try {
        await this.runAllChecks();
      } catch (error) {
        logger.error(LogCategory.SYSTEM, 'Periodic health check failed', 
          undefined, error as Error);
      }
    };

    // Run initial check
    runChecks();

    // Schedule periodic checks
    const intervalId = setInterval(runChecks, intervalMs);

    logger.info(LogCategory.SYSTEM, 
      `Started periodic health checks every ${intervalMs}ms`);

    // Store interval ID for cleanup
    (this as any).intervalId = intervalId;
  }

  /**
   * Stop periodic health checks
   */
  stopPeriodicChecks(): void {
    if (!this.isRunning) {
      return;
    }

    if ((this as any).intervalId) {
      clearInterval((this as any).intervalId);
      delete (this as any).intervalId;
    }

    this.isRunning = false;
    logger.info(LogCategory.SYSTEM, 'Stopped periodic health checks');
  }

  /**
   * Get last results for all checks
   */
  getLastResults(): Map<string, HealthCheckResult> {
    return new Map(this.lastResults);
  }

  /**
   * Register default system health checks
   */
  private registerDefaultChecks(): void {
    // Memory usage check
    this.registerCheck('memory', async () => {
      const memoryUsage = process.memoryUsage();
      const heapUsedMB = memoryUsage.heapUsed / 1024 / 1024;
      const heapTotalMB = memoryUsage.heapTotal / 1024 / 1024;
      const percentage = (heapUsedMB / heapTotalMB) * 100;

      let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
      let message = `Memory usage: ${Math.round(heapUsedMB)}MB (${Math.round(percentage)}%)`;

      if (heapUsedMB > 1000) { // 1GB
        status = 'unhealthy';
        message += ' - Critical memory usage';
      } else if (heapUsedMB > 500) { // 500MB
        status = 'degraded';
        message += ' - High memory usage';
      }

      return {
        status,
        message,
        details: {
          heapUsed: Math.round(heapUsedMB),
          heapTotal: Math.round(heapTotalMB),
          percentage: Math.round(percentage),
          rss: Math.round(memoryUsage.rss / 1024 / 1024),
          external: Math.round(memoryUsage.external / 1024 / 1024)
        }
      };
    });

    // Error rate check
    this.registerCheck('error_rate', async () => {
      const errorRate = ErrorMonitoring.getErrorRate();
      
      let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
      let message = `Error rate: ${errorRate.toFixed(2)} errors/minute`;

      if (errorRate > 20) {
        status = 'unhealthy';
        message += ' - Critical error rate';
      } else if (errorRate > 10) {
        status = 'degraded';
        message += ' - High error rate';
      }

      return {
        status,
        message,
        details: {
          errorRate,
          isHigh: ErrorMonitoring.isErrorRateHigh()
        }
      };
    });

    // Response time check
    this.registerCheck('response_time', async () => {
      const stats = performanceMonitor.getMetricStats('api_response_time');
      
      let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
      let message = `Average response time: ${Math.round(stats.average)}ms`;

      if (stats.average > 2000) {
        status = 'unhealthy';
        message += ' - Critical response time';
      } else if (stats.average > 1000) {
        status = 'degraded';
        message += ' - Slow response time';
      }

      return {
        status,
        message,
        details: {
          average: Math.round(stats.average),
          p95: Math.round(stats.p95),
          p99: Math.round(stats.p99),
          count: stats.count
        }
      };
    });

    // Process uptime check
    this.registerCheck('uptime', async () => {
      const uptimeSeconds = process.uptime();
      const uptimeHours = uptimeSeconds / 3600;

      return {
        status: 'healthy' as const,
        message: `Process uptime: ${Math.round(uptimeHours * 100) / 100} hours`,
        details: {
          seconds: Math.round(uptimeSeconds),
          hours: Math.round(uptimeHours * 100) / 100,
          startTime: new Date(Date.now() - uptimeSeconds * 1000).toISOString()
        }
      };
    });
  }

  /**
   * Express middleware for health check endpoint
   */
  getHealthCheckMiddleware() {
    return async (req: any, res: any) => {
      try {
        const healthReport = await this.generateHealthReport();
        
        const statusCode = healthReport.status === 'healthy' ? 200 :
                          healthReport.status === 'degraded' ? 200 : 503;

        res.status(statusCode).json(healthReport);
      } catch (error) {
        logger.error(LogCategory.SYSTEM, 'Health check endpoint failed', 
          { path: req.path }, error as Error);
        
        res.status(503).json({
          status: 'unhealthy',
          timestamp: new Date(),
          error: error instanceof Error ? error.message : 'Health check failed'
        });
      }
    };
  }
}

// Export singleton instance
export const healthCheckService = HealthCheckService.getInstance();