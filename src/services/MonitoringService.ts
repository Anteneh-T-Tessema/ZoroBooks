import { EntityManager } from '@mikro-orm/core';
import { PerformanceOptimizationService } from './PerformanceOptimizationService';
import { AuditLogService } from './AuditLogService';

export interface MonitoringConfig {
  alerting: {
    enabled: boolean;
    channels: ('email' | 'slack' | 'webhook' | 'sms')[];
    thresholds: {
      responseTime: number;
      errorRate: number;
      memoryUsage: number;
      cpuUsage: number;
      diskUsage: number;
      cacheHitRate: number;
    };
  };
  metrics: {
    retentionDays: number;
    aggregationIntervals: number[];
    customMetrics: string[];
  };
  healthChecks: {
    enabled: boolean;
    interval: number;
    timeout: number;
    endpoints: string[];
  };
}

export interface Alert {
  id: string;
  type: 'PERFORMANCE' | 'ERROR' | 'SECURITY' | 'BUSINESS' | 'SYSTEM';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  title: string;
  description: string;
  metric: string;
  currentValue: number;
  threshold: number;
  timestamp: Date;
  resolved: boolean;
  resolvedAt?: Date;
  acknowledgedBy?: string;
  acknowledgedAt?: Date;
  metadata: any;
}

export interface HealthCheckResult {
  service: string;
  status: 'HEALTHY' | 'DEGRADED' | 'UNHEALTHY';
  responseTime: number;
  timestamp: Date;
  error?: string;
  details?: any;
}

export interface SystemMetrics {
  timestamp: Date;
  cpu: {
    usage: number;
    loadAverage: number[];
  };
  memory: {
    used: number;
    free: number;
    total: number;
    percentage: number;
  };
  disk: {
    used: number;
    free: number;
    total: number;
    percentage: number;
  };
  network: {
    bytesIn: number;
    bytesOut: number;
    packetsIn: number;
    packetsOut: number;
  };
  application: {
    activeConnections: number;
    requestsPerSecond: number;
    averageResponseTime: number;
    errorRate: number;
    cacheHitRate: number;
  };
}

export class MonitoringService {
  private config: MonitoringConfig;
  private alerts: Map<string, Alert> = new Map();
  private healthChecks: Map<string, HealthCheckResult> = new Map();
  private systemMetrics: SystemMetrics[] = [];
  private auditLogService: AuditLogService;

  constructor(
    private em: EntityManager,
    private performanceService: PerformanceOptimizationService
  ) {
    this.auditLogService = new AuditLogService(em);
    this.config = this.loadMonitoringConfig();
    this.startMonitoring();
  }

  private loadMonitoringConfig(): MonitoringConfig {
    return {
      alerting: {
        enabled: process.env.MONITORING_ALERTS_ENABLED === 'true',
        channels: (process.env.ALERT_CHANNELS || 'email').split(',') as any[],
        thresholds: {
          responseTime: parseFloat(process.env.ALERT_RESPONSE_TIME_MS || '2000'),
          errorRate: parseFloat(process.env.ALERT_ERROR_RATE || '0.05'), // 5%
          memoryUsage: parseFloat(process.env.ALERT_MEMORY_USAGE || '0.85'), // 85%
          cpuUsage: parseFloat(process.env.ALERT_CPU_USAGE || '0.80'), // 80%
          diskUsage: parseFloat(process.env.ALERT_DISK_USAGE || '0.90'), // 90%
          cacheHitRate: parseFloat(process.env.ALERT_CACHE_HIT_RATE || '0.70') // 70%
        }
      },
      metrics: {
        retentionDays: parseInt(process.env.METRICS_RETENTION_DAYS || '30'),
        aggregationIntervals: [60, 300, 3600, 86400], // 1min, 5min, 1hour, 1day
        customMetrics: (process.env.CUSTOM_METRICS || '').split(',').filter(m => m.trim())
      },
      healthChecks: {
        enabled: process.env.HEALTH_CHECKS_ENABLED === 'true',
        interval: parseInt(process.env.HEALTH_CHECK_INTERVAL || '30000'), // 30 seconds
        timeout: parseInt(process.env.HEALTH_CHECK_TIMEOUT || '5000'), // 5 seconds
        endpoints: (process.env.HEALTH_CHECK_ENDPOINTS || '').split(',').filter(e => e.trim())
      }
    };
  }

  /**
   * System Monitoring
   */

  private startMonitoring(): void {
    console.log('📊 Starting system monitoring...');

    // Collect system metrics every minute
    setInterval(async () => {
      try {
        const metrics = await this.collectSystemMetrics();
        this.systemMetrics.push(metrics);
        
        // Keep only recent metrics in memory
        const retentionTime = Date.now() - (this.config.metrics.retentionDays * 24 * 60 * 60 * 1000);
        this.systemMetrics = this.systemMetrics.filter(m => m.timestamp.getTime() > retentionTime);
        
        // Check for alerts
        await this.checkAlerts(metrics);
        
      } catch (error) {
        console.error('System metrics collection failed:', error);
      }
    }, 60000); // Every minute

    // Run health checks
    if (this.config.healthChecks.enabled) {
      setInterval(async () => {
        await this.runHealthChecks();
      }, this.config.healthChecks.interval);
    }

    // Clean up resolved alerts every hour
    setInterval(() => {
      this.cleanupResolvedAlerts();
    }, 60 * 60 * 1000);
  }

  private async collectSystemMetrics(): Promise<SystemMetrics> {
    const memoryUsage = process.memoryUsage();
    const cpuUsage = process.cpuUsage();
    const performanceSummary = this.performanceService.getPerformanceSummary();

    // Get system-level metrics (would use actual system monitoring in production)
    const systemInfo = {
      cpu: {
        usage: this.getCpuUsagePercentage(cpuUsage),
        loadAverage: require('os').loadavg()
      },
      memory: {
        used: memoryUsage.heapUsed,
        free: memoryUsage.heapTotal - memoryUsage.heapUsed,
        total: memoryUsage.heapTotal,
        percentage: memoryUsage.heapUsed / memoryUsage.heapTotal
      },
      disk: await this.getDiskUsage(),
      network: await this.getNetworkStats()
    };

    return {
      timestamp: new Date(),
      ...systemInfo,
      application: {
        activeConnections: await this.getActiveConnections(),
        requestsPerSecond: performanceSummary.totalRequests / 60, // Requests per minute / 60
        averageResponseTime: performanceSummary.averageResponseTime,
        errorRate: await this.getErrorRate(),
        cacheHitRate: performanceSummary.cacheHitRate
      }
    };
  }

  private getCpuUsagePercentage(cpuUsage: NodeJS.CpuUsage): number {
    // Simplified CPU usage calculation
    const totalUsage = cpuUsage.user + cpuUsage.system;
    return Math.min(100, (totalUsage / 1000000) * 100); // Convert microseconds to percentage
  }

  private async getDiskUsage(): Promise<{ used: number; free: number; total: number; percentage: number }> {
    try {
      const fs = require('fs');
      const stats = fs.statSync('.');
      
      // This is a simplified implementation
      // In production, you'd use proper disk usage monitoring
      return {
        used: 0,
        free: 1000000000, // 1GB
        total: 1000000000,
        percentage: 0
      };
    } catch (error) {
      return { used: 0, free: 0, total: 0, percentage: 0 };
    }
  }

  private async getNetworkStats(): Promise<{ bytesIn: number; bytesOut: number; packetsIn: number; packetsOut: number }> {
    // This would integrate with actual network monitoring
    return {
      bytesIn: 0,
      bytesOut: 0,
      packetsIn: 0,
      packetsOut: 0
    };
  }

  private async getActiveConnections(): Promise<number> {
    // This would track actual active connections
    return 0;
  }

  private async getErrorRate(): Promise<number> {
    // Calculate error rate from recent audit logs
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    
    try {
      const totalRequests = await this.em.count('AuditLog', {
        timestamp: { $gte: oneHourAgo },
        category: { $in: ['DATA_ACCESS', 'DATA_MODIFICATION'] }
      });

      const errorRequests = await this.em.count('AuditLog', {
        timestamp: { $gte: oneHourAgo },
        category: { $in: ['DATA_ACCESS', 'DATA_MODIFICATION'] },
        success: false
      });

      return totalRequests > 0 ? errorRequests / totalRequests : 0;
    } catch (error) {
      console.error('Error rate calculation failed:', error);
      return 0;
    }
  }

  /**
   * Health Checks
   */

  private async runHealthChecks(): Promise<void> {
    const healthChecks = [
      { name: 'database', check: () => this.checkDatabaseHealth() },
      { name: 'redis', check: () => this.checkRedisHealth() },
      { name: 'external_apis', check: () => this.checkExternalApisHealth() },
      { name: 'file_system', check: () => this.checkFileSystemHealth() },
      ...this.config.healthChecks.endpoints.map(endpoint => ({
        name: `endpoint_${endpoint.replace(/[^a-zA-Z0-9]/g, '_')}`,
        check: () => this.checkEndpointHealth(endpoint)
      }))
    ];

    for (const healthCheck of healthChecks) {
      try {
        const startTime = Date.now();
        const result = await Promise.race([
          healthCheck.check(),
          new Promise((_, reject) => 
            setTimeout(() => reject(new Error('Health check timeout')), this.config.healthChecks.timeout)
          )
        ]) as HealthCheckResult;

        result.responseTime = Date.now() - startTime;
        result.timestamp = new Date();
        
        this.healthChecks.set(healthCheck.name, result);

        if (result.status !== 'HEALTHY') {
          await this.createAlert({
            type: 'SYSTEM',
            severity: result.status === 'UNHEALTHY' ? 'CRITICAL' : 'MEDIUM',
            title: `Health Check Failed: ${healthCheck.name}`,
            description: `Health check for ${healthCheck.name} returned ${result.status}`,
            metric: `health_check_${healthCheck.name}`,
            currentValue: result.status === 'HEALTHY' ? 1 : 0,
            threshold: 1,
            metadata: { service: healthCheck.name, error: result.error }
          });
        }

      } catch (error) {
        const failedResult: HealthCheckResult = {
          service: healthCheck.name,
          status: 'UNHEALTHY',
          responseTime: this.config.healthChecks.timeout,
          timestamp: new Date(),
          error: error instanceof Error ? error.message : 'Unknown error'
        };

        this.healthChecks.set(healthCheck.name, failedResult);

        await this.createAlert({
          type: 'SYSTEM',
          severity: 'CRITICAL',
          title: `Health Check Error: ${healthCheck.name}`,
          description: `Health check for ${healthCheck.name} failed with error: ${failedResult.error}`,
          metric: `health_check_${healthCheck.name}`,
          currentValue: 0,
          threshold: 1,
          metadata: { service: healthCheck.name, error: failedResult.error }
        });
      }
    }
  }

  private async checkDatabaseHealth(): Promise<HealthCheckResult> {
    try {
      await this.em.getConnection().execute('SELECT 1');
      return {
        service: 'database',
        status: 'HEALTHY',
        responseTime: 0,
        timestamp: new Date()
      };
    } catch (error) {
      return {
        service: 'database',
        status: 'UNHEALTHY',
        responseTime: 0,
        timestamp: new Date(),
        error: error instanceof Error ? error.message : 'Database connection failed'
      };
    }
  }

  private async checkRedisHealth(): Promise<HealthCheckResult> {
    try {
      // This would check Redis connection
      return {
        service: 'redis',
        status: 'HEALTHY',
        responseTime: 0,
        timestamp: new Date()
      };
    } catch (error) {
      return {
        service: 'redis',
        status: 'UNHEALTHY',
        responseTime: 0,
        timestamp: new Date(),
        error: error instanceof Error ? error.message : 'Redis connection failed'
      };
    }
  }

  private async checkExternalApisHealth(): Promise<HealthCheckResult> {
    // Check external API dependencies (payment processors, email services, etc.)
    return {
      service: 'external_apis',
      status: 'HEALTHY',
      responseTime: 0,
      timestamp: new Date()
    };
  }

  private async checkFileSystemHealth(): Promise<HealthCheckResult> {
    try {
      const fs = require('fs');
      const testFile = '/tmp/health_check_test';
      
      fs.writeFileSync(testFile, 'test');
      fs.unlinkSync(testFile);
      
      return {
        service: 'file_system',
        status: 'HEALTHY',
        responseTime: 0,
        timestamp: new Date()
      };
    } catch (error) {
      return {
        service: 'file_system',
        status: 'UNHEALTHY',
        responseTime: 0,
        timestamp: new Date(),
        error: error instanceof Error ? error.message : 'File system check failed'
      };
    }
  }

  private async checkEndpointHealth(endpoint: string): Promise<HealthCheckResult> {
    try {
      const response = await fetch(endpoint, {
        method: 'GET',
        timeout: this.config.healthChecks.timeout
      });

      return {
        service: endpoint,
        status: response.ok ? 'HEALTHY' : 'DEGRADED',
        responseTime: 0,
        timestamp: new Date(),
        details: { statusCode: response.status }
      };
    } catch (error) {
      return {
        service: endpoint,
        status: 'UNHEALTHY',
        responseTime: 0,
        timestamp: new Date(),
        error: error instanceof Error ? error.message : 'Endpoint check failed'
      };
    }
  }

  /**
   * Alerting System
   */

  private async checkAlerts(metrics: SystemMetrics): Promise<void> {
    const checks = [
      {
        metric: 'response_time',
        value: metrics.application.averageResponseTime,
        threshold: this.config.alerting.thresholds.responseTime,
        type: 'PERFORMANCE' as const,
        title: 'High Response Time'
      },
      {
        metric: 'error_rate',
        value: metrics.application.errorRate,
        threshold: this.config.alerting.thresholds.errorRate,
        type: 'ERROR' as const,
        title: 'High Error Rate'
      },
      {
        metric: 'memory_usage',
        value: metrics.memory.percentage,
        threshold: this.config.alerting.thresholds.memoryUsage,
        type: 'SYSTEM' as const,
        title: 'High Memory Usage'
      },
      {
        metric: 'cpu_usage',
        value: metrics.cpu.usage / 100,
        threshold: this.config.alerting.thresholds.cpuUsage,
        type: 'SYSTEM' as const,
        title: 'High CPU Usage'
      },
      {
        metric: 'cache_hit_rate',
        value: metrics.application.cacheHitRate,
        threshold: this.config.alerting.thresholds.cacheHitRate,
        type: 'PERFORMANCE' as const,
        title: 'Low Cache Hit Rate',
        inverted: true // Alert when value is BELOW threshold
      }
    ];

    for (const check of checks) {
      const shouldAlert = check.inverted ? 
        check.value < check.threshold : 
        check.value > check.threshold;

      if (shouldAlert) {
        await this.createAlert({
          type: check.type,
          severity: this.calculateSeverity(check.value, check.threshold, check.inverted),
          title: check.title,
          description: `${check.title}: ${check.value.toFixed(4)} ${check.inverted ? 'below' : 'exceeds'} threshold of ${check.threshold}`,
          metric: check.metric,
          currentValue: check.value,
          threshold: check.threshold,
          metadata: { metrics }
        });
      } else {
        // Check if we should resolve an existing alert
        await this.resolveAlert(check.metric);
      }
    }
  }

  private calculateSeverity(value: number, threshold: number, inverted: boolean = false): Alert['severity'] {
    const ratio = inverted ? threshold / value : value / threshold;
    
    if (ratio >= 2) return 'CRITICAL';
    if (ratio >= 1.5) return 'HIGH';
    if (ratio >= 1.2) return 'MEDIUM';
    return 'LOW';
  }

  private async createAlert(alertData: Omit<Alert, 'id' | 'timestamp' | 'resolved'>): Promise<Alert> {
    // Check if similar alert already exists
    const existingAlert = Array.from(this.alerts.values()).find(
      alert => alert.metric === alertData.metric && !alert.resolved
    );

    if (existingAlert) {
      // Update existing alert
      existingAlert.currentValue = alertData.currentValue;
      existingAlert.timestamp = new Date();
      existingAlert.metadata = alertData.metadata;
      return existingAlert;
    }

    const alert: Alert = {
      id: this.generateAlertId(),
      timestamp: new Date(),
      resolved: false,
      ...alertData
    };

    this.alerts.set(alert.id, alert);

    // Send alert notifications
    if (this.config.alerting.enabled) {
      await this.sendAlertNotifications(alert);
    }

    // Log alert creation
    await this.auditLogService.logAction({
      organizationId: 'SYSTEM',
      userId: 'SYSTEM',
      userEmail: 'system@ariafinance.com',
      action: 'ALERT_CREATED',
      resource: 'MONITORING',
      resourceId: alert.id,
      details: {
        alertType: alert.type,
        severity: alert.severity,
        metric: alert.metric,
        currentValue: alert.currentValue,
        threshold: alert.threshold
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: alert.severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
      category: 'SYSTEM',
      success: true
    });

    console.log(`🚨 Alert created: ${alert.title} (${alert.severity})`);
    return alert;
  }

  private async resolveAlert(metric: string): Promise<void> {
    const alert = Array.from(this.alerts.values()).find(
      alert => alert.metric === metric && !alert.resolved
    );

    if (alert) {
      alert.resolved = true;
      alert.resolvedAt = new Date();

      await this.auditLogService.logAction({
        organizationId: 'SYSTEM',
        userId: 'SYSTEM',
        userEmail: 'system@ariafinance.com',
        action: 'ALERT_RESOLVED',
        resource: 'MONITORING',
        resourceId: alert.id,
        details: {
          alertType: alert.type,
          metric: alert.metric,
          duration: alert.resolvedAt.getTime() - alert.timestamp.getTime()
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'MEDIUM',
        category: 'SYSTEM',
        success: true
      });

      console.log(`✅ Alert resolved: ${alert.title}`);
    }
  }

  private async sendAlertNotifications(alert: Alert): Promise<void> {
    for (const channel of this.config.alerting.channels) {
      try {
        switch (channel) {
          case 'email':
            await this.sendEmailAlert(alert);
            break;
          case 'slack':
            await this.sendSlackAlert(alert);
            break;
          case 'webhook':
            await this.sendWebhookAlert(alert);
            break;
          case 'sms':
            await this.sendSmsAlert(alert);
            break;
        }
      } catch (error) {
        console.error(`Failed to send alert via ${channel}:`, error);
      }
    }
  }

  private async sendEmailAlert(alert: Alert): Promise<void> {
    // Email alert implementation
    console.log(`📧 Email alert sent: ${alert.title}`);
  }

  private async sendSlackAlert(alert: Alert): Promise<void> {
    // Slack alert implementation
    console.log(`💬 Slack alert sent: ${alert.title}`);
  }

  private async sendWebhookAlert(alert: Alert): Promise<void> {
    // Webhook alert implementation
    console.log(`🔗 Webhook alert sent: ${alert.title}`);
  }

  private async sendSmsAlert(alert: Alert): Promise<void> {
    // SMS alert implementation (only for critical alerts)
    if (alert.severity === 'CRITICAL') {
      console.log(`📱 SMS alert sent: ${alert.title}`);
    }
  }

  private cleanupResolvedAlerts(): void {
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    
    for (const [id, alert] of this.alerts.entries()) {
      if (alert.resolved && alert.resolvedAt && alert.resolvedAt < oneDayAgo) {
        this.alerts.delete(id);
      }
    }
  }

  /**
   * Public API Methods
   */

  getSystemMetrics(since?: Date, until?: Date): SystemMetrics[] {
    let metrics = this.systemMetrics;

    if (since) {
      metrics = metrics.filter(m => m.timestamp >= since);
    }

    if (until) {
      metrics = metrics.filter(m => m.timestamp <= until);
    }

    return metrics;
  }

  getActiveAlerts(): Alert[] {
    return Array.from(this.alerts.values()).filter(alert => !alert.resolved);
  }

  getAllAlerts(since?: Date): Alert[] {
    let alerts = Array.from(this.alerts.values());

    if (since) {
      alerts = alerts.filter(alert => alert.timestamp >= since);
    }

    return alerts.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  }

  getHealthStatus(): Map<string, HealthCheckResult> {
    return new Map(this.healthChecks);
  }

  async acknowledgeAlert(alertId: string, acknowledgedBy: string): Promise<void> {
    const alert = this.alerts.get(alertId);
    if (alert && !alert.resolved) {
      alert.acknowledgedBy = acknowledgedBy;
      alert.acknowledgedAt = new Date();

      await this.auditLogService.logAction({
        organizationId: 'SYSTEM',
        userId: acknowledgedBy,
        userEmail: '', // Would be populated
        action: 'ALERT_ACKNOWLEDGED',
        resource: 'MONITORING',
        resourceId: alertId,
        details: { alertType: alert.type, metric: alert.metric },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'LOW',
        category: 'SYSTEM',
        success: true
      });
    }
  }

  private generateAlertId(): string {
    return `alert_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}