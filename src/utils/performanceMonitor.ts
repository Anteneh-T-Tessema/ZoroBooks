import { logger, LogCategory, LogLevel } from './logger';

export interface PerformanceMetric {
  name: string;
  value: number;
  unit: 'ms' | 'bytes' | 'count' | 'percentage';
  timestamp: Date;
  context?: any;
}

export interface PerformanceThreshold {
  name: string;
  warningThreshold: number;
  criticalThreshold: number;
  unit: string;
}

export interface TimerResult {
  duration: number;
  end: () => number;
}

/**
 * Performance monitoring and metrics collection
 */
export class PerformanceMonitor {
  private static instance: PerformanceMonitor;
  private metrics: Map<string, PerformanceMetric[]> = new Map();
  private activeTimers: Map<string, number> = new Map();
  private thresholds: Map<string, PerformanceThreshold> = new Map();

  private constructor() {
    this.setupDefaultThresholds();
    this.startPeriodicReporting();
  }

  static getInstance(): PerformanceMonitor {
    if (!PerformanceMonitor.instance) {
      PerformanceMonitor.instance = new PerformanceMonitor();
    }
    return PerformanceMonitor.instance;
  }

  /**
   * Setup default performance thresholds
   */
  private setupDefaultThresholds(): void {
    this.thresholds.set('api_response_time', {
      name: 'API Response Time',
      warningThreshold: 1000, // 1 second
      criticalThreshold: 5000, // 5 seconds
      unit: 'ms'
    });

    this.thresholds.set('database_query_time', {
      name: 'Database Query Time',
      warningThreshold: 500, // 500ms
      criticalThreshold: 2000, // 2 seconds
      unit: 'ms'
    });

    this.thresholds.set('bank_sync_time', {
      name: 'Bank Sync Time',
      warningThreshold: 10000, // 10 seconds
      criticalThreshold: 30000, // 30 seconds
      unit: 'ms'
    });

    this.thresholds.set('memory_usage', {
      name: 'Memory Usage',
      warningThreshold: 500 * 1024 * 1024, // 500MB
      criticalThreshold: 1024 * 1024 * 1024, // 1GB
      unit: 'bytes'
    });

    this.thresholds.set('cpu_usage', {
      name: 'CPU Usage',
      warningThreshold: 70, // 70%
      criticalThreshold: 90, // 90%
      unit: 'percentage'
    });
  }

  /**
   * Start a performance timer
   */
  startTimer(name: string, context?: any): string {
    const timerId = `${name}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    this.activeTimers.set(timerId, Date.now());
    
    logger.debug(LogCategory.PERFORMANCE, `Started timer: ${name}`, { 
      timerId, 
      ...context 
    });
    
    return timerId;
  }

  /**
   * End a performance timer and record the metric
   */
  endTimer(timerId: string, context?: any): number {
    const startTime = this.activeTimers.get(timerId);
    if (!startTime) {
      logger.warn(LogCategory.PERFORMANCE, `Timer not found: ${timerId}`);
      return 0;
    }

    const duration = Date.now() - startTime;
    this.activeTimers.delete(timerId);

    // Extract metric name from timer ID
    const metricName = timerId.split('_')[0];
    this.recordMetric(metricName, duration, 'ms', context);

    return duration;
  }

  /**
   * Time a function execution
   */
  async timeFunction<T>(
    name: string, 
    fn: () => Promise<T>, 
    context?: any
  ): Promise<{ result: T; duration: number }> {
    const timerId = this.startTimer(name, context);
    
    try {
      const result = await fn();
      const duration = this.endTimer(timerId, context);
      
      return { result, duration };
    } catch (error) {
      const duration = this.endTimer(timerId, { ...context, error: true });
      
      logger.error(LogCategory.PERFORMANCE, `Function ${name} failed after ${duration}ms`, 
        { ...context, duration }, error as Error);
      
      throw error;
    }
  }

  /**
   * Time a synchronous function execution
   */
  timeFunctionSync<T>(
    name: string, 
    fn: () => T, 
    context?: any
  ): { result: T; duration: number } {
    const startTime = Date.now();
    
    try {
      const result = fn();
      const duration = Date.now() - startTime;
      
      this.recordMetric(name, duration, 'ms', context);
      
      return { result, duration };
    } catch (error) {
      const duration = Date.now() - startTime;
      
      logger.error(LogCategory.PERFORMANCE, `Function ${name} failed after ${duration}ms`, 
        { ...context, duration }, error as Error);
      
      throw error;
    }
  }

  /**
   * Record a performance metric
   */
  recordMetric(name: string, value: number, unit: 'ms' | 'bytes' | 'count' | 'percentage', context?: any): void {
    const metric: PerformanceMetric = {
      name,
      value,
      unit,
      timestamp: new Date(),
      context
    };

    // Store metric
    if (!this.metrics.has(name)) {
      this.metrics.set(name, []);
    }
    
    const metricHistory = this.metrics.get(name)!;
    metricHistory.push(metric);

    // Keep only last 1000 metrics per type
    if (metricHistory.length > 1000) {
      metricHistory.splice(0, metricHistory.length - 1000);
    }

    // Check thresholds
    this.checkThreshold(metric);

    // Log performance metric
    logger.performance(`${name}: ${value}${unit}`, context, { 
      metric: name, 
      value, 
      unit 
    });
  }

  /**
   * Check if metric exceeds thresholds
   */
  private checkThreshold(metric: PerformanceMetric): void {
    const threshold = this.thresholds.get(metric.name);
    if (!threshold) return;

    if (metric.value >= threshold.criticalThreshold) {
      logger.error(LogCategory.PERFORMANCE, 
        `CRITICAL: ${threshold.name} exceeded critical threshold`, 
        metric.context, 
        undefined, 
        {
          metric: metric.name,
          value: metric.value,
          threshold: threshold.criticalThreshold,
          unit: metric.unit
        }
      );
    } else if (metric.value >= threshold.warningThreshold) {
      logger.warn(LogCategory.PERFORMANCE, 
        `WARNING: ${threshold.name} exceeded warning threshold`, 
        metric.context, 
        {
          metric: metric.name,
          value: metric.value,
          threshold: threshold.warningThreshold,
          unit: metric.unit
        }
      );
    }
  }

  /**
   * Get metrics for a specific name
   */
  getMetrics(name: string, limit?: number): PerformanceMetric[] {
    const metrics = this.metrics.get(name) || [];
    return limit ? metrics.slice(-limit) : metrics;
  }

  /**
   * Get all metric names
   */
  getMetricNames(): string[] {
    return Array.from(this.metrics.keys());
  }

  /**
   * Get metric statistics
   */
  getMetricStats(name: string, windowMs: number = 5 * 60 * 1000): {
    count: number;
    average: number;
    min: number;
    max: number;
    p95: number;
    p99: number;
  } {
    const cutoffTime = new Date(Date.now() - windowMs);
    const metrics = this.getMetrics(name).filter(m => m.timestamp > cutoffTime);

    if (metrics.length === 0) {
      return { count: 0, average: 0, min: 0, max: 0, p95: 0, p99: 0 };
    }

    const values = metrics.map(m => m.value).sort((a, b) => a - b);
    const sum = values.reduce((a, b) => a + b, 0);

    return {
      count: values.length,
      average: sum / values.length,
      min: values[0],
      max: values[values.length - 1],
      p95: values[Math.floor(values.length * 0.95)],
      p99: values[Math.floor(values.length * 0.99)]
    };
  }

  /**
   * Monitor system resources
   */
  recordSystemMetrics(): void {
    // Memory usage
    const memoryUsage = process.memoryUsage();
    this.recordMetric('memory_heap_used', memoryUsage.heapUsed, 'bytes');
    this.recordMetric('memory_heap_total', memoryUsage.heapTotal, 'bytes');
    this.recordMetric('memory_rss', memoryUsage.rss, 'bytes');
    this.recordMetric('memory_external', memoryUsage.external, 'bytes');

    // CPU usage (approximation using process.cpuUsage())
    const cpuUsage = process.cpuUsage();
    const totalCpuTime = cpuUsage.user + cpuUsage.system;
    this.recordMetric('cpu_time_total', totalCpuTime / 1000, 'ms'); // Convert to ms

    // Process uptime
    this.recordMetric('process_uptime', process.uptime() * 1000, 'ms');

    // Event loop lag (approximation)
    const start = process.hrtime.bigint();
    setImmediate(() => {
      const lag = Number(process.hrtime.bigint() - start) / 1000000; // Convert to ms
      this.recordMetric('event_loop_lag', lag, 'ms');
    });
  }

  /**
   * Start periodic system metrics collection
   */
  private startPeriodicReporting(): void {
    // Record system metrics every 30 seconds
    setInterval(() => {
      this.recordSystemMetrics();
    }, 30000);

    // Log performance summary every 5 minutes
    setInterval(() => {
      this.logPerformanceSummary();
    }, 5 * 60 * 1000);
  }

  /**
   * Log performance summary
   */
  private logPerformanceSummary(): void {
    const metricNames = this.getMetricNames();
    const summary: any = {};

    metricNames.forEach(name => {
      const stats = this.getMetricStats(name);
      if (stats.count > 0) {
        summary[name] = {
          count: stats.count,
          avg: Math.round(stats.average * 100) / 100,
          p95: Math.round(stats.p95 * 100) / 100,
          p99: Math.round(stats.p99 * 100) / 100
        };
      }
    });

    logger.performance('Performance Summary (5min window)', undefined, summary);
  }

  /**
   * Set custom threshold
   */
  setThreshold(name: string, threshold: PerformanceThreshold): void {
    this.thresholds.set(name, threshold);
    logger.info(LogCategory.PERFORMANCE, `Updated threshold for ${name}`, undefined, threshold);
  }

  /**
   * Get all thresholds
   */
  getThresholds(): Map<string, PerformanceThreshold> {
    return new Map(this.thresholds);
  }

  /**
   * Clear metrics older than specified time
   */
  clearOldMetrics(olderThanMs: number = 24 * 60 * 60 * 1000): void {
    const cutoffTime = new Date(Date.now() - olderThanMs);
    let totalCleared = 0;

    for (const [name, metrics] of this.metrics.entries()) {
      const originalLength = metrics.length;
      const filteredMetrics = metrics.filter(m => m.timestamp > cutoffTime);
      this.metrics.set(name, filteredMetrics);
      totalCleared += originalLength - filteredMetrics.length;
    }

    if (totalCleared > 0) {
      logger.info(LogCategory.PERFORMANCE, `Cleared ${totalCleared} old performance metrics`);
    }
  }

  /**
   * Export performance data
   */
  exportMetrics(): {
    metrics: Record<string, PerformanceMetric[]>;
    stats: Record<string, any>;
    thresholds: Record<string, PerformanceThreshold>;
  } {
    const metrics: Record<string, PerformanceMetric[]> = {};
    const stats: Record<string, any> = {};
    const thresholds: Record<string, PerformanceThreshold> = {};

    // Export metrics
    for (const [name, metricList] of this.metrics.entries()) {
      metrics[name] = metricList.slice(-100); // Last 100 metrics
      stats[name] = this.getMetricStats(name);
    }

    // Export thresholds
    for (const [name, threshold] of this.thresholds.entries()) {
      thresholds[name] = threshold;
    }

    return { metrics, stats, thresholds };
  }
}

// Export singleton instance
export const performanceMonitor = PerformanceMonitor.getInstance();