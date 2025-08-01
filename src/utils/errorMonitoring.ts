import { BaseError, ErrorCode } from '../errors/CustomErrors';
import { AuditLogger } from './auditLogger';

export interface ErrorMetrics {
  totalErrors: number;
  errorsByCode: Record<string, number>;
  errorsByStatusCode: Record<number, number>;
  operationalErrors: number;
  systemErrors: number;
  recentErrors: Array<{
    timestamp: Date;
    code: string;
    message: string;
    statusCode: number;
    isOperational: boolean;
  }>;
}

export interface HealthCheckResult {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: Date;
  services: Record<string, {
    status: 'up' | 'down' | 'degraded';
    responseTime?: number;
    lastError?: string;
    circuitBreakerState?: string;
  }>;
  metrics: {
    errorRate: number;
    averageResponseTime: number;
    memoryUsage: NodeJS.MemoryUsage;
    uptime: number;
  };
}

/**
 * Error monitoring and metrics collection
 */
export class ErrorMonitoring {
  private static errors: Array<{
    timestamp: Date;
    code: string;
    message: string;
    statusCode: number;
    isOperational: boolean;
    context?: any;
  }> = [];

  private static readonly MAX_STORED_ERRORS = 1000;
  private static readonly METRICS_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

  /**
   * Record an error for monitoring
   */
  static recordError(error: BaseError, context?: any): void {
    const errorRecord = {
      timestamp: new Date(),
      code: error.code,
      message: error.message,
      statusCode: error.statusCode,
      isOperational: error.isOperational,
      context: context || error.context
    };

    this.errors.push(errorRecord);

    // Keep only recent errors to prevent memory leaks
    if (this.errors.length > this.MAX_STORED_ERRORS) {
      this.errors = this.errors.slice(-this.MAX_STORED_ERRORS);
    }

    // Log critical errors immediately
    if (!error.isOperational || error.statusCode >= 500) {
      console.error('Critical error recorded:', errorRecord);
    }
  }

  /**
   * Get error metrics for monitoring dashboard
   */
  static getErrorMetrics(windowMs: number = this.METRICS_WINDOW_MS): ErrorMetrics {
    const cutoffTime = new Date(Date.now() - windowMs);
    const recentErrors = this.errors.filter(error => error.timestamp > cutoffTime);

    const errorsByCode: Record<string, number> = {};
    const errorsByStatusCode: Record<number, number> = {};
    let operationalErrors = 0;
    let systemErrors = 0;

    recentErrors.forEach(error => {
      // Count by error code
      errorsByCode[error.code] = (errorsByCode[error.code] || 0) + 1;
      
      // Count by status code
      errorsByStatusCode[error.statusCode] = (errorsByStatusCode[error.statusCode] || 0) + 1;
      
      // Count by type
      if (error.isOperational) {
        operationalErrors++;
      } else {
        systemErrors++;
      }
    });

    return {
      totalErrors: recentErrors.length,
      errorsByCode,
      errorsByStatusCode,
      operationalErrors,
      systemErrors,
      recentErrors: recentErrors.slice(-10) // Last 10 errors
    };
  }

  /**
   * Get error rate (errors per minute)
   */
  static getErrorRate(windowMs: number = this.METRICS_WINDOW_MS): number {
    const metrics = this.getErrorMetrics(windowMs);
    const windowMinutes = windowMs / (60 * 1000);
    return metrics.totalErrors / windowMinutes;
  }

  /**
   * Check if error rate is above threshold
   */
  static isErrorRateHigh(threshold: number = 10): boolean {
    return this.getErrorRate() > threshold;
  }

  /**
   * Get most common errors
   */
  static getMostCommonErrors(limit: number = 5): Array<{
    code: string;
    count: number;
    percentage: number;
  }> {
    const metrics = this.getErrorMetrics();
    const total = metrics.totalErrors;

    if (total === 0) return [];

    return Object.entries(metrics.errorsByCode)
      .map(([code, count]) => ({
        code,
        count,
        percentage: (count / total) * 100
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
  }

  /**
   * Clear old error records
   */
  static clearOldErrors(olderThanMs: number = 24 * 60 * 60 * 1000): void {
    const cutoffTime = new Date(Date.now() - olderThanMs);
    const initialCount = this.errors.length;
    
    this.errors = this.errors.filter(error => error.timestamp > cutoffTime);
    
    const removedCount = initialCount - this.errors.length;
    if (removedCount > 0) {
      console.log(`Cleared ${removedCount} old error records`);
    }
  }

  /**
   * Export error data for external monitoring systems
   */
  static exportErrorData(): any {
    return {
      timestamp: new Date().toISOString(),
      metrics: this.getErrorMetrics(),
      errorRate: this.getErrorRate(),
      mostCommonErrors: this.getMostCommonErrors(),
      systemHealth: this.getSystemHealth()
    };
  }

  /**
   * Get basic system health indicators
   */
  private static getSystemHealth(): any {
    const memoryUsage = process.memoryUsage();
    const uptime = process.uptime();
    
    return {
      memoryUsage: {
        rss: Math.round(memoryUsage.rss / 1024 / 1024), // MB
        heapUsed: Math.round(memoryUsage.heapUsed / 1024 / 1024), // MB
        heapTotal: Math.round(memoryUsage.heapTotal / 1024 / 1024), // MB
        external: Math.round(memoryUsage.external / 1024 / 1024) // MB
      },
      uptime: Math.round(uptime),
      nodeVersion: process.version,
      platform: process.platform
    };
  }
}

/**
 * Health check service
 */
export class HealthCheckService {
  private static checks: Map<string, () => Promise<boolean>> = new Map();
  private static lastResults: Map<string, { status: boolean; timestamp: Date; responseTime: number }> = new Map();

  /**
   * Register a health check
   */
  static registerCheck(name: string, checkFunction: () => Promise<boolean>): void {
    this.checks.set(name, checkFunction);
  }

  /**
   * Run all health checks
   */
  static async runHealthChecks(): Promise<HealthCheckResult> {
    const services: Record<string, any> = {};
    let overallStatus: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';

    // Run all registered checks
    for (const [name, checkFn] of this.checks.entries()) {
      const startTime = Date.now();
      
      try {
        const isHealthy = await Promise.race([
          checkFn(),
          new Promise<boolean>((_, reject) => 
            setTimeout(() => reject(new Error('Health check timeout')), 5000)
          )
        ]);

        const responseTime = Date.now() - startTime;
        
        services[name] = {
          status: isHealthy ? 'up' : 'down',
          responseTime
        };

        this.lastResults.set(name, {
          status: isHealthy,
          timestamp: new Date(),
          responseTime
        });

        if (!isHealthy) {
          overallStatus = overallStatus === 'healthy' ? 'degraded' : 'unhealthy';
        }

      } catch (error) {
        const responseTime = Date.now() - startTime;
        
        services[name] = {
          status: 'down',
          responseTime,
          lastError: error instanceof Error ? error.message : 'Unknown error'
        };

        overallStatus = 'unhealthy';
      }
    }

    // Get error metrics
    const errorMetrics = ErrorMonitoring.getErrorMetrics();
    const errorRate = ErrorMonitoring.getErrorRate();

    // Adjust status based on error rate
    if (errorRate > 20) {
      overallStatus = 'unhealthy';
    } else if (errorRate > 10) {
      overallStatus = overallStatus === 'healthy' ? 'degraded' : overallStatus;
    }

    return {
      status: overallStatus,
      timestamp: new Date(),
      services,
      metrics: {
        errorRate,
        averageResponseTime: this.calculateAverageResponseTime(),
        memoryUsage: process.memoryUsage(),
        uptime: process.uptime()
      }
    };
  }

  /**
   * Calculate average response time from last results
   */
  private static calculateAverageResponseTime(): number {
    const results = Array.from(this.lastResults.values());
    if (results.length === 0) return 0;

    const totalTime = results.reduce((sum, result) => sum + result.responseTime, 0);
    return Math.round(totalTime / results.length);
  }

  /**
   * Get health check endpoint handler
   */
  static getHealthCheckHandler() {
    return async (req: any, res: any) => {
      try {
        const healthResult = await this.runHealthChecks();
        
        const statusCode = healthResult.status === 'healthy' ? 200 :
                          healthResult.status === 'degraded' ? 200 : 503;

        res.status(statusCode).json(healthResult);
      } catch (error) {
        res.status(503).json({
          status: 'unhealthy',
          timestamp: new Date(),
          error: error instanceof Error ? error.message : 'Health check failed'
        });
      }
    };
  }
}

// Register default health checks
HealthCheckService.registerCheck('memory', async () => {
  const memoryUsage = process.memoryUsage();
  const heapUsedMB = memoryUsage.heapUsed / 1024 / 1024;
  return heapUsedMB < 500; // Healthy if using less than 500MB
});

HealthCheckService.registerCheck('error-rate', async () => {
  return !ErrorMonitoring.isErrorRateHigh(15); // Healthy if error rate < 15/min
});

// Auto-cleanup old errors every hour
setInterval(() => {
  ErrorMonitoring.clearOldErrors();
}, 60 * 60 * 1000);