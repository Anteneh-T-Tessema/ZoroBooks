import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { MonitoringService } from '../services/MonitoringService';
import { PerformanceOptimizationService } from '../services/PerformanceOptimizationService';

export class MonitoringController {
  private monitoringService: MonitoringService;
  private performanceService: PerformanceOptimizationService;

  constructor(em: EntityManager) {
    this.performanceService = new PerformanceOptimizationService(em);
    this.monitoringService = new MonitoringService(em, this.performanceService);
  }

  async getDashboard(req: Request, res: Response): Promise<void> {
    try {
      const { timeRange = '1h' } = req.query;
      
      // Calculate time range
      const now = new Date();
      const timeRangeMs = this.parseTimeRange(timeRange as string);
      const since = new Date(now.getTime() - timeRangeMs);

      // Get system metrics
      const systemMetrics = this.monitoringService.getSystemMetrics(since, now);
      const latestMetrics = systemMetrics[systemMetrics.length - 1];

      // Get performance summary
      const performanceSummary = this.performanceService.getPerformanceSummary();

      // Get active alerts
      const activeAlerts = this.monitoringService.getActiveAlerts();

      // Get health status
      const healthStatus = this.monitoringService.getHealthStatus();
      const healthSummary = {
        healthy: 0,
        degraded: 0,
        unhealthy: 0,
        total: healthStatus.size
      };

      healthStatus.forEach(health => {
        switch (health.status) {
          case 'HEALTHY':
            healthSummary.healthy++;
            break;
          case 'DEGRADED':
            healthSummary.degraded++;
            break;
          case 'UNHEALTHY':
            healthSummary.unhealthy++;
            break;
        }
      });

      // Calculate uptime
      const uptime = process.uptime();

      // Get recent performance metrics
      const recentMetrics = this.performanceService.getPerformanceMetrics(
        undefined, 
        new Date(now.getTime() - 60 * 60 * 1000) // Last hour
      );

      const dashboard = {
        timestamp: now.toISOString(),
        timeRange: timeRange,
        overview: {
          uptime: {
            seconds: uptime,
            formatted: this.formatUptime(uptime)
          },
          systemStatus: healthSummary.unhealthy > 0 ? 'UNHEALTHY' : 
                       healthSummary.degraded > 0 ? 'DEGRADED' : 'HEALTHY',
          activeAlerts: activeAlerts.length,
          criticalAlerts: activeAlerts.filter(a => a.severity === 'CRITICAL').length
        },
        performance: {
          averageResponseTime: performanceSummary.averageResponseTime,
          requestsPerSecond: performanceSummary.totalRequests / 3600, // Requests per hour / 3600
          errorRate: (recentMetrics.filter(m => m.operation.includes('error')).length / recentMetrics.length) || 0,
          cacheHitRate: performanceSummary.cacheHitRate,
          topSlowOperations: performanceSummary.topSlowOperations.slice(0, 5)
        },
        system: latestMetrics ? {
          cpu: {
            usage: latestMetrics.cpu.usage,
            loadAverage: latestMetrics.cpu.loadAverage
          },
          memory: {
            usage: latestMetrics.memory.percentage,
            used: this.formatBytes(latestMetrics.memory.used),
            total: this.formatBytes(latestMetrics.memory.total)
          },
          disk: {
            usage: latestMetrics.disk.percentage,
            used: this.formatBytes(latestMetrics.disk.used),
            total: this.formatBytes(latestMetrics.disk.total)
          },
          application: {
            activeConnections: latestMetrics.application.activeConnections,
            requestsPerSecond: latestMetrics.application.requestsPerSecond,
            averageResponseTime: latestMetrics.application.averageResponseTime
          }
        } : null,
        health: {
          summary: healthSummary,
          services: Array.from(healthStatus.entries()).map(([name, health]) => ({
            name,
            status: health.status,
            responseTime: health.responseTime,
            lastCheck: health.timestamp,
            error: health.error
          }))
        },
        alerts: {
          active: activeAlerts.length,
          critical: activeAlerts.filter(a => a.severity === 'CRITICAL').length,
          high: activeAlerts.filter(a => a.severity === 'HIGH').length,
          medium: activeAlerts.filter(a => a.severity === 'MEDIUM').length,
          low: activeAlerts.filter(a => a.severity === 'LOW').length,
          recent: activeAlerts.slice(0, 10).map(alert => ({
            id: alert.id,
            type: alert.type,
            severity: alert.severity,
            title: alert.title,
            metric: alert.metric,
            currentValue: alert.currentValue,
            threshold: alert.threshold,
            timestamp: alert.timestamp,
            acknowledged: !!alert.acknowledgedBy
          }))
        },
        trends: this.calculateTrends(systemMetrics)
      };

      res.json({
        success: true,
        data: dashboard
      });
    } catch (error) {
      console.error('Error getting monitoring dashboard:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'DASHBOARD_ERROR',
          message: 'Failed to get monitoring dashboard',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async getMetrics(req: Request, res: Response): Promise<void> {
    try {
      const { 
        timeRange = '1h', 
        metric, 
        aggregation = 'avg',
        interval = '5m' 
      } = req.query;

      const now = new Date();
      const timeRangeMs = this.parseTimeRange(timeRange as string);
      const since = new Date(now.getTime() - timeRangeMs);

      const systemMetrics = this.monitoringService.getSystemMetrics(since, now);
      
      let data;
      if (metric) {
        data = this.extractMetricData(systemMetrics, metric as string, aggregation as string, interval as string);
      } else {
        data = systemMetrics;
      }

      res.json({
        success: true,
        data: {
          timeRange: timeRange,
          since: since.toISOString(),
          until: now.toISOString(),
          metric: metric || 'all',
          aggregation: aggregation,
          interval: interval,
          points: data
        }
      });
    } catch (error) {
      console.error('Error getting metrics:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'METRICS_ERROR',
          message: 'Failed to get metrics',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async getAlerts(req: Request, res: Response): Promise<void> {
    try {
      const { 
        status = 'all', 
        severity, 
        type, 
        since,
        limit = '50' 
      } = req.query;

      let alerts = this.monitoringService.getAllAlerts(
        since ? new Date(since as string) : undefined
      );

      // Filter by status
      if (status === 'active') {
        alerts = alerts.filter(alert => !alert.resolved);
      } else if (status === 'resolved') {
        alerts = alerts.filter(alert => alert.resolved);
      }

      // Filter by severity
      if (severity) {
        alerts = alerts.filter(alert => alert.severity === severity);
      }

      // Filter by type
      if (type) {
        alerts = alerts.filter(alert => alert.type === type);
      }

      // Apply limit
      const limitNum = parseInt(limit as string);
      alerts = alerts.slice(0, limitNum);

      res.json({
        success: true,
        data: {
          alerts: alerts.map(alert => ({
            id: alert.id,
            type: alert.type,
            severity: alert.severity,
            title: alert.title,
            description: alert.description,
            metric: alert.metric,
            currentValue: alert.currentValue,
            threshold: alert.threshold,
            timestamp: alert.timestamp,
            resolved: alert.resolved,
            resolvedAt: alert.resolvedAt,
            acknowledgedBy: alert.acknowledgedBy,
            acknowledgedAt: alert.acknowledgedAt
          })),
          total: alerts.length,
          filters: { status, severity, type, since, limit }
        }
      });
    } catch (error) {
      console.error('Error getting alerts:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'ALERTS_ERROR',
          message: 'Failed to get alerts',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async acknowledgeAlert(req: Request, res: Response): Promise<void> {
    try {
      const { alertId } = req.params;
      const user = req.user as any;

      await this.monitoringService.acknowledgeAlert(alertId, user.id);

      res.json({
        success: true,
        message: 'Alert acknowledged successfully'
      });
    } catch (error) {
      console.error('Error acknowledging alert:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'ACKNOWLEDGE_ERROR',
          message: 'Failed to acknowledge alert',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async getHealthStatus(req: Request, res: Response): Promise<void> {
    try {
      const healthStatus = this.monitoringService.getHealthStatus();
      
      const services = Array.from(healthStatus.entries()).map(([name, health]) => ({
        name,
        status: health.status,
        responseTime: health.responseTime,
        lastCheck: health.timestamp,
        error: health.error,
        details: health.details
      }));

      const summary = {
        overall: services.every(s => s.status === 'HEALTHY') ? 'HEALTHY' :
                services.some(s => s.status === 'UNHEALTHY') ? 'UNHEALTHY' : 'DEGRADED',
        healthy: services.filter(s => s.status === 'HEALTHY').length,
        degraded: services.filter(s => s.status === 'DEGRADED').length,
        unhealthy: services.filter(s => s.status === 'UNHEALTHY').length,
        total: services.length
      };

      res.json({
        success: true,
        data: {
          summary,
          services,
          timestamp: new Date().toISOString()
        }
      });
    } catch (error) {
      console.error('Error getting health status:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'HEALTH_ERROR',
          message: 'Failed to get health status',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async getPerformanceReport(req: Request, res: Response): Promise<void> {
    try {
      const { timeRange = '24h' } = req.query;
      
      const now = new Date();
      const timeRangeMs = this.parseTimeRange(timeRange as string);
      const since = new Date(now.getTime() - timeRangeMs);

      const performanceMetrics = this.performanceService.getPerformanceMetrics(undefined, since);
      const systemMetrics = this.monitoringService.getSystemMetrics(since, now);

      // Calculate performance statistics
      const responseTimeStats = this.calculateStats(performanceMetrics.map(m => m.duration));
      const memoryUsageStats = this.calculateStats(systemMetrics.map(m => m.memory.percentage));
      const cpuUsageStats = this.calculateStats(systemMetrics.map(m => m.cpu.usage));

      // Group metrics by operation
      const operationStats = new Map<string, number[]>();
      performanceMetrics.forEach(metric => {
        if (!operationStats.has(metric.operation)) {
          operationStats.set(metric.operation, []);
        }
        operationStats.get(metric.operation)!.push(metric.duration);
      });

      const operationSummary = Array.from(operationStats.entries()).map(([operation, durations]) => ({
        operation,
        count: durations.length,
        ...this.calculateStats(durations)
      })).sort((a, b) => b.average - a.average);

      const report = {
        timeRange: timeRange,
        period: {
          since: since.toISOString(),
          until: now.toISOString()
        },
        summary: {
          totalRequests: performanceMetrics.length,
          averageResponseTime: responseTimeStats.average,
          p95ResponseTime: responseTimeStats.p95,
          p99ResponseTime: responseTimeStats.p99,
          slowestOperation: operationSummary[0]?.operation || 'N/A',
          averageMemoryUsage: memoryUsageStats.average,
          peakMemoryUsage: memoryUsageStats.max,
          averageCpuUsage: cpuUsageStats.average,
          peakCpuUsage: cpuUsageStats.max
        },
        responseTime: {
          ...responseTimeStats,
          trend: this.calculateTrend(performanceMetrics.map(m => ({ timestamp: m.timestamp, value: m.duration })))
        },
        operations: operationSummary.slice(0, 20), // Top 20 operations
        systemResources: {
          memory: {
            ...memoryUsageStats,
            trend: this.calculateTrend(systemMetrics.map(m => ({ timestamp: m.timestamp, value: m.memory.percentage })))
          },
          cpu: {
            ...cpuUsageStats,
            trend: this.calculateTrend(systemMetrics.map(m => ({ timestamp: m.timestamp, value: m.cpu.usage })))
          }
        },
        recommendations: this.generatePerformanceRecommendations(responseTimeStats, memoryUsageStats, cpuUsageStats, operationSummary)
      };

      res.json({
        success: true,
        data: report
      });
    } catch (error) {
      console.error('Error getting performance report:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'PERFORMANCE_REPORT_ERROR',
          message: 'Failed to get performance report',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  /**
   * Utility methods
   */

  private parseTimeRange(timeRange: string): number {
    const unit = timeRange.slice(-1);
    const value = parseInt(timeRange.slice(0, -1));

    switch (unit) {
      case 'm': return value * 60 * 1000; // minutes
      case 'h': return value * 60 * 60 * 1000; // hours
      case 'd': return value * 24 * 60 * 60 * 1000; // days
      case 'w': return value * 7 * 24 * 60 * 60 * 1000; // weeks
      default: return 60 * 60 * 1000; // default 1 hour
    }
  }

  private formatUptime(seconds: number): string {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);

    if (days > 0) {
      return `${days}d ${hours}h ${minutes}m ${secs}s`;
    } else if (hours > 0) {
      return `${hours}h ${minutes}m ${secs}s`;
    } else if (minutes > 0) {
      return `${minutes}m ${secs}s`;
    } else {
      return `${secs}s`;
    }
  }

  private formatBytes(bytes: number): string {
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    if (bytes === 0) return '0 B';
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${(bytes / Math.pow(1024, i)).toFixed(2)} ${sizes[i]}`;
  }

  private extractMetricData(systemMetrics: any[], metric: string, aggregation: string, interval: string): any[] {
    // This would implement metric extraction and aggregation logic
    // For now, return simplified data
    return systemMetrics.map(m => ({
      timestamp: m.timestamp,
      value: this.getMetricValue(m, metric)
    }));
  }

  private getMetricValue(systemMetric: any, metric: string): number {
    switch (metric) {
      case 'cpu_usage': return systemMetric.cpu.usage;
      case 'memory_usage': return systemMetric.memory.percentage;
      case 'disk_usage': return systemMetric.disk.percentage;
      case 'response_time': return systemMetric.application.averageResponseTime;
      case 'error_rate': return systemMetric.application.errorRate;
      case 'cache_hit_rate': return systemMetric.application.cacheHitRate;
      default: return 0;
    }
  }

  private calculateTrends(systemMetrics: any[]): any {
    if (systemMetrics.length < 2) {
      return {
        cpu: 'stable',
        memory: 'stable',
        responseTime: 'stable',
        errorRate: 'stable'
      };
    }

    const recent = systemMetrics.slice(-10); // Last 10 data points
    const older = systemMetrics.slice(-20, -10); // Previous 10 data points

    return {
      cpu: this.calculateTrend(recent.map(m => ({ timestamp: m.timestamp, value: m.cpu.usage }))),
      memory: this.calculateTrend(recent.map(m => ({ timestamp: m.timestamp, value: m.memory.percentage }))),
      responseTime: this.calculateTrend(recent.map(m => ({ timestamp: m.timestamp, value: m.application.averageResponseTime }))),
      errorRate: this.calculateTrend(recent.map(m => ({ timestamp: m.timestamp, value: m.application.errorRate })))
    };
  }

  private calculateTrend(dataPoints: Array<{ timestamp: Date; value: number }>): 'increasing' | 'decreasing' | 'stable' {
    if (dataPoints.length < 2) return 'stable';

    const firstHalf = dataPoints.slice(0, Math.floor(dataPoints.length / 2));
    const secondHalf = dataPoints.slice(Math.floor(dataPoints.length / 2));

    const firstAvg = firstHalf.reduce((sum, p) => sum + p.value, 0) / firstHalf.length;
    const secondAvg = secondHalf.reduce((sum, p) => sum + p.value, 0) / secondHalf.length;

    const changePercent = Math.abs((secondAvg - firstAvg) / firstAvg);

    if (changePercent < 0.05) return 'stable'; // Less than 5% change
    return secondAvg > firstAvg ? 'increasing' : 'decreasing';
  }

  private calculateStats(values: number[]): {
    min: number;
    max: number;
    average: number;
    median: number;
    p95: number;
    p99: number;
    stdDev: number;
  } {
    if (values.length === 0) {
      return { min: 0, max: 0, average: 0, median: 0, p95: 0, p99: 0, stdDev: 0 };
    }

    const sorted = [...values].sort((a, b) => a - b);
    const sum = values.reduce((a, b) => a + b, 0);
    const average = sum / values.length;

    const variance = values.reduce((sum, value) => sum + Math.pow(value - average, 2), 0) / values.length;
    const stdDev = Math.sqrt(variance);

    return {
      min: sorted[0],
      max: sorted[sorted.length - 1],
      average,
      median: sorted[Math.floor(sorted.length / 2)],
      p95: sorted[Math.floor(sorted.length * 0.95)],
      p99: sorted[Math.floor(sorted.length * 0.99)],
      stdDev
    };
  }

  private generatePerformanceRecommendations(
    responseTime: any,
    memory: any,
    cpu: any,
    operations: any[]
  ): string[] {
    const recommendations: string[] = [];

    if (responseTime.average > 1000) {
      recommendations.push('Average response time is high (>1s). Consider optimizing slow operations or adding caching.');
    }

    if (memory.average > 0.8) {
      recommendations.push('Memory usage is high (>80%). Consider increasing memory or optimizing memory-intensive operations.');
    }

    if (cpu.average > 0.7) {
      recommendations.push('CPU usage is high (>70%). Consider scaling horizontally or optimizing CPU-intensive operations.');
    }

    if (operations.length > 0 && operations[0].average > 2000) {
      recommendations.push(`Slowest operation "${operations[0].operation}" takes ${operations[0].average.toFixed(0)}ms on average. Consider optimization.`);
    }

    if (recommendations.length === 0) {
      recommendations.push('System performance is within acceptable ranges. Continue monitoring.');
    }

    return recommendations;
  }
}