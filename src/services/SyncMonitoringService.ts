import { EntityManager } from '@mikro-orm/core';
import { BankConnection, Organization } from '../models';
import { AuditLogger } from '../utils/auditLogger';
import { ErrorMonitoring } from '../utils/errorMonitoring';
import { ExternalServiceError, ErrorCode } from '../errors/CustomErrors';

export interface SyncAlert {
  id: string;
  connectionId: string;
  organizationId: string;
  alertType: 'SYNC_FAILURE' | 'SYNC_DELAY' | 'CONNECTION_ERROR' | 'HIGH_FAILURE_RATE';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  message: string;
  details: any;
  timestamp: Date;
  acknowledged: boolean;
  acknowledgedBy?: string;
  acknowledgedAt?: Date;
}

export interface SyncMetrics {
  connectionId: string;
  organizationId: string;
  totalSyncs: number;
  successfulSyncs: number;
  failedSyncs: number;
  successRate: number;
  averageDuration: number;
  lastSuccessfulSync?: Date;
  lastFailedSync?: Date;
  consecutiveFailures: number;
  totalTransactionsImported: number;
  totalDuplicatesDetected: number;
}

export interface SyncHealthReport {
  overallHealth: 'HEALTHY' | 'DEGRADED' | 'UNHEALTHY';
  totalConnections: number;
  activeConnections: number;
  healthyConnections: number;
  degradedConnections: number;
  unhealthyConnections: number;
  alerts: SyncAlert[];
  metrics: SyncMetrics[];
  recommendations: string[];
}

/**
 * Monitoring service for bank synchronization operations
 */
export class SyncMonitoringService {
  private alerts: Map<string, SyncAlert> = new Map();
  private metrics: Map<string, SyncMetrics> = new Map();
  private syncHistory: Map<string, Array<{
    timestamp: Date;
    success: boolean;
    duration: number;
    transactionCount: number;
    error?: string;
  }>> = new Map();

  constructor(private em: EntityManager) {}

  /**
   * Record a sync operation result
   */
  recordSyncResult(
    connectionId: string,
    organizationId: string,
    success: boolean,
    duration: number,
    transactionCount: number = 0,
    duplicateCount: number = 0,
    error?: string
  ): void {
    // Update sync history
    const history = this.syncHistory.get(connectionId) || [];
    history.push({
      timestamp: new Date(),
      success,
      duration,
      transactionCount,
      error
    });

    // Keep only last 100 sync records per connection
    if (history.length > 100) {
      history.splice(0, history.length - 100);
    }
    this.syncHistory.set(connectionId, history);

    // Update metrics
    this.updateMetrics(connectionId, organizationId, success, duration, transactionCount, duplicateCount);

    // Check for alerts
    this.checkForAlerts(connectionId, organizationId, success, error);

    console.log(`📊 Recorded sync result for ${connectionId}: ${success ? 'SUCCESS' : 'FAILURE'} (${duration}ms)`);
  }

  /**
   * Update metrics for a connection
   */
  private updateMetrics(
    connectionId: string,
    organizationId: string,
    success: boolean,
    duration: number,
    transactionCount: number,
    duplicateCount: number
  ): void {
    let metrics = this.metrics.get(connectionId);
    
    if (!metrics) {
      metrics = {
        connectionId,
        organizationId,
        totalSyncs: 0,
        successfulSyncs: 0,
        failedSyncs: 0,
        successRate: 0,
        averageDuration: 0,
        consecutiveFailures: 0,
        totalTransactionsImported: 0,
        totalDuplicatesDetected: 0
      };
    }

    // Update counters
    metrics.totalSyncs++;
    if (success) {
      metrics.successfulSyncs++;
      metrics.consecutiveFailures = 0;
      metrics.lastSuccessfulSync = new Date();
      metrics.totalTransactionsImported += transactionCount;
      metrics.totalDuplicatesDetected += duplicateCount;
    } else {
      metrics.failedSyncs++;
      metrics.consecutiveFailures++;
      metrics.lastFailedSync = new Date();
    }

    // Calculate success rate
    metrics.successRate = (metrics.successfulSyncs / metrics.totalSyncs) * 100;

    // Calculate average duration
    const history = this.syncHistory.get(connectionId) || [];
    const totalDuration = history.reduce((sum, record) => sum + record.duration, 0);
    metrics.averageDuration = totalDuration / history.length;

    this.metrics.set(connectionId, metrics);
  }

  /**
   * Check for alert conditions
   */
  private checkForAlerts(
    connectionId: string,
    organizationId: string,
    success: boolean,
    error?: string
  ): void {
    const metrics = this.metrics.get(connectionId);
    if (!metrics) return;

    // Check for consecutive failures
    if (metrics.consecutiveFailures >= 3) {
      this.createAlert(
        connectionId,
        organizationId,
        'HIGH_FAILURE_RATE',
        'CRITICAL',
        `Connection has ${metrics.consecutiveFailures} consecutive sync failures`,
        { consecutiveFailures: metrics.consecutiveFailures, error }
      );
    }

    // Check for low success rate
    if (metrics.totalSyncs >= 10 && metrics.successRate < 50) {
      this.createAlert(
        connectionId,
        organizationId,
        'HIGH_FAILURE_RATE',
        'HIGH',
        `Connection has low success rate: ${metrics.successRate.toFixed(1)}%`,
        { successRate: metrics.successRate, totalSyncs: metrics.totalSyncs }
      );
    }

    // Check for sync delays (no successful sync in 48 hours)
    if (metrics.lastSuccessfulSync) {
      const hoursSinceLastSync = (Date.now() - metrics.lastSuccessfulSync.getTime()) / (1000 * 60 * 60);
      if (hoursSinceLastSync > 48) {
        this.createAlert(
          connectionId,
          organizationId,
          'SYNC_DELAY',
          'MEDIUM',
          `No successful sync in ${Math.round(hoursSinceLastSync)} hours`,
          { hoursSinceLastSync, lastSuccessfulSync: metrics.lastSuccessfulSync }
        );
      }
    }

    // Check for specific error patterns
    if (!success && error) {
      if (error.includes('PLAID') || error.includes('authentication')) {
        this.createAlert(
          connectionId,
          organizationId,
          'CONNECTION_ERROR',
          'HIGH',
          'Bank connection authentication error',
          { error }
        );
      }
    }
  }

  /**
   * Create an alert
   */
  private createAlert(
    connectionId: string,
    organizationId: string,
    alertType: SyncAlert['alertType'],
    severity: SyncAlert['severity'],
    message: string,
    details: any
  ): void {
    const alertId = `${connectionId}-${alertType}-${Date.now()}`;
    
    // Check if similar alert already exists and is not acknowledged
    const existingAlert = Array.from(this.alerts.values()).find(alert =>
      alert.connectionId === connectionId &&
      alert.alertType === alertType &&
      !alert.acknowledged
    );

    if (existingAlert) {
      // Update existing alert
      existingAlert.message = message;
      existingAlert.details = details;
      existingAlert.timestamp = new Date();
      console.log(`🔄 Updated existing alert: ${alertType} for ${connectionId}`);
      return;
    }

    const alert: SyncAlert = {
      id: alertId,
      connectionId,
      organizationId,
      alertType,
      severity,
      message,
      details,
      timestamp: new Date(),
      acknowledged: false
    };

    this.alerts.set(alertId, alert);

    console.log(`🚨 Created alert: ${severity} - ${message} (${connectionId})`);

    // Log critical alerts to audit system
    if (severity === 'CRITICAL' || severity === 'HIGH') {
      AuditLogger.logSecurityEvent(
        'system',
        'sync_alert_created',
        {
          alertType,
          severity,
          connectionId,
          message
        },
        undefined,
        false
      );
    }
  }

  /**
   * Get all active alerts
   */
  getActiveAlerts(organizationId?: string): SyncAlert[] {
    const alerts = Array.from(this.alerts.values())
      .filter(alert => !alert.acknowledged);

    if (organizationId) {
      return alerts.filter(alert => alert.organizationId === organizationId);
    }

    return alerts.sort((a, b) => {
      // Sort by severity (CRITICAL > HIGH > MEDIUM > LOW) then by timestamp
      const severityOrder = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
      const severityDiff = severityOrder[b.severity] - severityOrder[a.severity];
      if (severityDiff !== 0) return severityDiff;
      return b.timestamp.getTime() - a.timestamp.getTime();
    });
  }

  /**
   * Acknowledge an alert
   */
  acknowledgeAlert(alertId: string, acknowledgedBy: string): boolean {
    const alert = this.alerts.get(alertId);
    if (!alert) return false;

    alert.acknowledged = true;
    alert.acknowledgedBy = acknowledgedBy;
    alert.acknowledgedAt = new Date();

    console.log(`✅ Alert acknowledged: ${alertId} by ${acknowledgedBy}`);
    return true;
  }

  /**
   * Get metrics for a connection
   */
  getConnectionMetrics(connectionId: string): SyncMetrics | undefined {
    return this.metrics.get(connectionId);
  }

  /**
   * Get metrics for all connections in an organization
   */
  getOrganizationMetrics(organizationId: string): SyncMetrics[] {
    return Array.from(this.metrics.values())
      .filter(metrics => metrics.organizationId === organizationId);
  }

  /**
   * Generate comprehensive health report
   */
  async generateHealthReport(organizationId?: string): Promise<SyncHealthReport> {
    const connections = await this.em.find(BankConnection, 
      organizationId ? { organization: { id: organizationId } } : {},
      { populate: ['organization'] }
    );

    const activeConnections = connections.filter(conn => conn.is_active);
    const metrics = organizationId 
      ? this.getOrganizationMetrics(organizationId)
      : Array.from(this.metrics.values());

    // Categorize connections by health
    let healthyConnections = 0;
    let degradedConnections = 0;
    let unhealthyConnections = 0;

    metrics.forEach(metric => {
      if (metric.successRate >= 90 && metric.consecutiveFailures === 0) {
        healthyConnections++;
      } else if (metric.successRate >= 70 && metric.consecutiveFailures < 3) {
        degradedConnections++;
      } else {
        unhealthyConnections++;
      }
    });

    // Determine overall health
    let overallHealth: SyncHealthReport['overallHealth'] = 'HEALTHY';
    if (unhealthyConnections > 0 || degradedConnections > activeConnections.length * 0.3) {
      overallHealth = 'UNHEALTHY';
    } else if (degradedConnections > 0) {
      overallHealth = 'DEGRADED';
    }

    // Generate recommendations
    const recommendations: string[] = [];
    
    if (unhealthyConnections > 0) {
      recommendations.push(`${unhealthyConnections} connections need immediate attention`);
    }
    
    if (degradedConnections > 0) {
      recommendations.push(`${degradedConnections} connections showing degraded performance`);
    }

    const criticalAlerts = this.getActiveAlerts(organizationId)
      .filter(alert => alert.severity === 'CRITICAL').length;
    
    if (criticalAlerts > 0) {
      recommendations.push(`${criticalAlerts} critical alerts require immediate action`);
    }

    return {
      overallHealth,
      totalConnections: connections.length,
      activeConnections: activeConnections.length,
      healthyConnections,
      degradedConnections,
      unhealthyConnections,
      alerts: this.getActiveAlerts(organizationId),
      metrics,
      recommendations
    };
  }

  /**
   * Get sync history for a connection
   */
  getSyncHistory(connectionId: string, limit: number = 50): Array<{
    timestamp: Date;
    success: boolean;
    duration: number;
    transactionCount: number;
    error?: string;
  }> {
    const history = this.syncHistory.get(connectionId) || [];
    return history.slice(-limit).reverse(); // Most recent first
  }

  /**
   * Clear old alerts and metrics
   */
  cleanup(olderThanDays: number = 30): void {
    const cutoffDate = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000);
    
    // Remove old acknowledged alerts
    for (const [alertId, alert] of this.alerts.entries()) {
      if (alert.acknowledged && alert.acknowledgedAt && alert.acknowledgedAt < cutoffDate) {
        this.alerts.delete(alertId);
      }
    }

    // Clean up old sync history
    for (const [connectionId, history] of this.syncHistory.entries()) {
      const recentHistory = history.filter(record => record.timestamp > cutoffDate);
      if (recentHistory.length !== history.length) {
        this.syncHistory.set(connectionId, recentHistory);
      }
    }

    console.log(`🧹 Cleaned up monitoring data older than ${olderThanDays} days`);
  }

  /**
   * Export monitoring data for external systems
   */
  exportMonitoringData(): {
    alerts: SyncAlert[];
    metrics: SyncMetrics[];
    summary: {
      totalConnections: number;
      activeAlerts: number;
      averageSuccessRate: number;
      totalSyncsToday: number;
    };
  } {
    const alerts = Array.from(this.alerts.values());
    const metrics = Array.from(this.metrics.values());
    
    const activeAlerts = alerts.filter(alert => !alert.acknowledged).length;
    const averageSuccessRate = metrics.length > 0 
      ? metrics.reduce((sum, m) => sum + m.successRate, 0) / metrics.length 
      : 0;

    // Calculate syncs today
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    let totalSyncsToday = 0;
    for (const history of this.syncHistory.values()) {
      totalSyncsToday += history.filter(record => record.timestamp >= today).length;
    }

    return {
      alerts,
      metrics,
      summary: {
        totalConnections: metrics.length,
        activeAlerts,
        averageSuccessRate,
        totalSyncsToday
      }
    };
  }
}