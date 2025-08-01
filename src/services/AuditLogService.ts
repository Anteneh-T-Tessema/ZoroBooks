import { EntityManager } from '@mikro-orm/core';
import { Request } from 'express';
import * as crypto from 'crypto';

// Extend Request interface to include user property
declare module 'express-serve-static-core' {
  interface Request {
    user?: {
      organizationId: string;
      userId: string;
      email?: string;
      roles?: string[];
    };
    sessionID?: string;
  }
}

export interface AuditLogEntry {
  id?: string;
  organizationId: string;
  userId: string;
  userEmail: string;
  action: string;
  resource: string;
  resourceId?: string;
  details: any;
  ipAddress: string;
  userAgent: string;
  sessionId?: string;
  timestamp: Date;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  category: 'AUTHENTICATION' | 'AUTHORIZATION' | 'DATA_ACCESS' | 'DATA_MODIFICATION' | 
           'PAYMENT' | 'SECURITY' | 'SYSTEM' | 'COMPLIANCE' | 'TRAVEL_EXPENSE_MANAGEMENT' | 'MILEAGE_RATE_MANAGEMENT';
  success: boolean;
  errorMessage?: string;
  metadata?: {
    requestId?: string;
    correlationId?: string;
    duration?: number;
    dataSize?: number;
    [key: string]: any;
  };
}

export interface AuditQuery {
  organizationId?: string;
  userId?: string;
  action?: string;
  resource?: string;
  category?: string;
  severity?: string;
  success?: boolean;
  startDate?: Date;
  endDate?: Date;
  ipAddress?: string;
  limit?: number;
  offset?: number;
}

export class AuditLogService {
  constructor(private em: EntityManager) {}

  async logAction(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): Promise<void> {
    try {
      const auditEntry = this.em.create('AuditLog', {
        ...entry,
        timestamp: new Date(),
        id: crypto.randomUUID()
      });

      await this.em.persistAndFlush(auditEntry);

      // For critical security events, also log to external security system
      if (entry.severity === 'CRITICAL') {
        await this.logToCriticalSecuritySystem(entry);
      }
    } catch (error) {
      // Audit logging should never fail the main operation
      console.error('Failed to write audit log:', error);
      
      // Try to log to fallback system
      await this.logToFallbackSystem(entry, error);
    }
  }

  async logFromRequest(
    req: Request,
    action: string,
    resource: string,
    details: any,
    options: {
      resourceId?: string;
      severity?: AuditLogEntry['severity'];
      category?: AuditLogEntry['category'];
      success?: boolean;
      errorMessage?: string;
      metadata?: AuditLogEntry['metadata'];
    } = {}
  ): Promise<void> {
    const user = req.user as any;
    if (!user) {
      console.warn('Attempted to log audit entry without user context');
      return;
    }

    const entry: Omit<AuditLogEntry, 'id' | 'timestamp'> = {
      organizationId: user.organizationId,
      userId: user.id,
      userEmail: user.email,
      action,
      resource,
      resourceId: options.resourceId,
      details: this.sanitizeDetails(details),
      ipAddress: this.getClientIpAddress(req),
      userAgent: req.headers['user-agent'] || 'Unknown',
      sessionId: req.sessionID,
      severity: options.severity || 'MEDIUM',
      category: options.category || 'DATA_ACCESS',
      success: options.success !== undefined ? options.success : true,
      errorMessage: options.errorMessage,
      metadata: {
        requestId: req.headers['x-request-id'] as string,
        correlationId: req.headers['x-correlation-id'] as string,
        ...options.metadata
      }
    };

    await this.logAction(entry);
  }

  async logAuthenticationEvent(
    email: string,
    action: 'LOGIN_ATTEMPT' | 'LOGIN_SUCCESS' | 'LOGIN_FAILURE' | 'LOGOUT' | 'PASSWORD_RESET',
    ipAddress: string,
    userAgent: string,
    details: any = {},
    success: boolean = true,
    errorMessage?: string
  ): Promise<void> {
    const entry: Omit<AuditLogEntry, 'id' | 'timestamp'> = {
      organizationId: details.organizationId || 'SYSTEM',
      userId: details.userId || 'ANONYMOUS',
      userEmail: email,
      action,
      resource: 'AUTHENTICATION',
      details: this.sanitizeDetails(details),
      ipAddress,
      userAgent,
      severity: success ? 'MEDIUM' : 'HIGH',
      category: 'AUTHENTICATION',
      success,
      errorMessage
    };

    await this.logAction(entry);
  }

  async logPaymentEvent(
    userId: string,
    organizationId: string,
    userEmail: string,
    action: 'PAYMENT_INITIATED' | 'PAYMENT_COMPLETED' | 'PAYMENT_FAILED' | 'REFUND_INITIATED' | 'REFUND_COMPLETED',
    paymentId: string,
    amount: number,
    currency: string,
    ipAddress: string,
    userAgent: string,
    success: boolean = true,
    errorMessage?: string
  ): Promise<void> {
    const entry: Omit<AuditLogEntry, 'id' | 'timestamp'> = {
      organizationId,
      userId,
      userEmail,
      action,
      resource: 'PAYMENT',
      resourceId: paymentId,
      details: {
        amount,
        currency,
        // Don't log sensitive payment details
        paymentMethodType: 'REDACTED'
      },
      ipAddress,
      userAgent,
      severity: 'HIGH',
      category: 'PAYMENT',
      success,
      errorMessage
    };

    await this.logAction(entry);
  }

  async logDataAccess(
    userId: string,
    organizationId: string,
    userEmail: string,
    resource: string,
    resourceId: string,
    action: 'READ' | 'create' | 'update' | 'delete',
    ipAddress: string,
    userAgent: string,
    dataSize?: number
  ): Promise<void> {
    const entry: Omit<AuditLogEntry, 'id' | 'timestamp'> = {
      organizationId,
      userId,
      userEmail,
      action: action.toUpperCase(),
      resource: resource.toUpperCase(),
      resourceId,
      details: {
        operation: action,
        resourceType: resource
      },
      ipAddress,
      userAgent,
      severity: action === 'delete' ? 'HIGH' : 'MEDIUM',
      category: action === 'READ' ? 'DATA_ACCESS' : 'DATA_MODIFICATION',
      success: true,
      metadata: {
        dataSize
      }
    };

    await this.logAction(entry);
  }

  async logSecurityEvent(
    action: string,
    details: any,
    severity: AuditLogEntry['severity'] = 'HIGH',
    ipAddress: string = 'SYSTEM',
    userAgent: string = 'SYSTEM'
  ): Promise<void> {
    const entry: Omit<AuditLogEntry, 'id' | 'timestamp'> = {
      organizationId: 'SYSTEM',
      userId: 'SYSTEM',
      userEmail: 'system@ariafinance.com',
      action,
      resource: 'SECURITY',
      details: this.sanitizeDetails(details),
      ipAddress,
      userAgent,
      severity,
      category: 'SECURITY',
      success: true
    };

    await this.logAction(entry);
  }

  async queryAuditLogs(query: AuditQuery): Promise<{
    logs: AuditLogEntry[];
    total: number;
    page: number;
    limit: number;
  }> {
    const em = this.em.fork();
    const whereClause: any = {};

    if (query.organizationId) {
      whereClause.organizationId = query.organizationId;
    }

    if (query.userId) {
      whereClause.userId = query.userId;
    }

    if (query.action) {
      whereClause.action = query.action;
    }

    if (query.resource) {
      whereClause.resource = query.resource;
    }

    if (query.category) {
      whereClause.category = query.category;
    }

    if (query.severity) {
      whereClause.severity = query.severity;
    }

    if (query.success !== undefined) {
      whereClause.success = query.success;
    }

    if (query.ipAddress) {
      whereClause.ipAddress = query.ipAddress;
    }

    if (query.startDate || query.endDate) {
      whereClause.timestamp = {};
      if (query.startDate) {
        whereClause.timestamp.$gte = query.startDate;
      }
      if (query.endDate) {
        whereClause.timestamp.$lte = query.endDate;
      }
    }

    const limit = Math.min(query.limit || 100, 1000); // Max 1000 records
    const offset = query.offset || 0;

    // Mock implementation for now - in production would use actual AuditLog entity
    const logs: AuditLogEntry[] = [];
    const total = 0;

    return {
      logs,
      total,
      page: Math.floor(offset / limit) + 1,
      limit
    };
  }

  async getSecuritySummary(organizationId: string, days: number = 30): Promise<{
    totalEvents: number;
    criticalEvents: number;
    failedLogins: number;
    suspiciousActivity: number;
    topActions: Array<{ action: string; count: number }>;
    topIpAddresses: Array<{ ipAddress: string; count: number }>;
    recentCriticalEvents: AuditLogEntry[];
  }> {
    const em = this.em.fork();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const baseQuery = {
      organizationId,
      timestamp: { $gte: startDate }
    };

    // Get total events
    const totalEvents = await em.count('AuditLog', baseQuery);

    // Get critical events
    const criticalEvents = await em.count('AuditLog', {
      ...baseQuery,
      severity: 'CRITICAL'
    });

    // Get failed logins
    const failedLogins = await em.count('AuditLog', {
      ...baseQuery,
      category: 'AUTHENTICATION',
      success: false
    });

    // Get suspicious activity (multiple failed attempts from same IP)
    const suspiciousIps = await em.getConnection().execute(`
      SELECT ip_address, COUNT(*) as attempt_count
      FROM audit_logs 
      WHERE organization_id = ? 
        AND timestamp >= ? 
        AND success = false 
        AND category = 'AUTHENTICATION'
      GROUP BY ip_address 
      HAVING COUNT(*) >= 5
    `, [organizationId, startDate]);

    const suspiciousActivity = suspiciousIps.length;

    // Get top actions
    const topActionsResult = await em.getConnection().execute(`
      SELECT action, COUNT(*) as count
      FROM audit_logs 
      WHERE organization_id = ? AND timestamp >= ?
      GROUP BY action 
      ORDER BY count DESC 
      LIMIT 10
    `, [organizationId, startDate]);

    const topActions = topActionsResult.map((row: any) => ({
      action: row.action,
      count: parseInt(row.count)
    }));

    // Get top IP addresses
    const topIpsResult = await em.getConnection().execute(`
      SELECT ip_address, COUNT(*) as count
      FROM audit_logs 
      WHERE organization_id = ? AND timestamp >= ?
      GROUP BY ip_address 
      ORDER BY count DESC 
      LIMIT 10
    `, [organizationId, startDate]);

    const topIpAddresses = topIpsResult.map((row: any) => ({
      ipAddress: row.ip_address,
      count: parseInt(row.count)
    }));

    // Mock implementation for now - in production would use actual AuditLog entity
    const recentCriticalEvents: AuditLogEntry[] = [];

    return {
      totalEvents,
      criticalEvents,
      failedLogins,
      suspiciousActivity,
      topActions,
      topIpAddresses,
      recentCriticalEvents
    };
  }

  async exportAuditLogs(
    query: AuditQuery,
    format: 'CSV' | 'JSON' = 'CSV'
  ): Promise<Buffer> {
    const result = await this.queryAuditLogs({
      ...query,
      limit: 10000 // Max export limit
    });

    if (format === 'JSON') {
      return Buffer.from(JSON.stringify(result.logs, null, 2));
    }

    // CSV format
    const headers = [
      'Timestamp',
      'User Email',
      'Action',
      'Resource',
      'Resource ID',
      'IP Address',
      'Success',
      'Severity',
      'Category',
      'Error Message'
    ];

    const csvRows = [headers.join(',')];

    result.logs.forEach(log => {
      const row = [
        log.timestamp.toISOString(),
        log.userEmail,
        log.action,
        log.resource,
        log.resourceId || '',
        log.ipAddress,
        log.success.toString(),
        log.severity,
        log.category,
        log.errorMessage || ''
      ];

      // Escape CSV values
      const escapedRow = row.map(value => 
        typeof value === 'string' && value.includes(',') ? `"${value}"` : value
      );

      csvRows.push(escapedRow.join(','));
    });

    return Buffer.from(csvRows.join('\n'));
  }

  private sanitizeDetails(details: any): any {
    if (!details || typeof details !== 'object') {
      return details;
    }

    const sanitized = { ...details };
    
    // Remove sensitive fields
    const sensitiveFields = [
      'password',
      'token',
      'secret',
      'key',
      'cardNumber',
      'cvv',
      'ssn',
      'taxId',
      'bankAccount'
    ];

    const sanitizeObject = (obj: any): any => {
      if (Array.isArray(obj)) {
        return obj.map(sanitizeObject);
      }

      if (obj && typeof obj === 'object') {
        const result: any = {};
        for (const [key, value] of Object.entries(obj)) {
          const lowerKey = key.toLowerCase();
          if (sensitiveFields.some(field => lowerKey.includes(field))) {
            result[key] = '[REDACTED]';
          } else {
            result[key] = sanitizeObject(value);
          }
        }
        return result;
      }

      return obj;
    };

    return sanitizeObject(sanitized);
  }

  private getClientIpAddress(req: Request): string {
    return (
      req.headers['x-forwarded-for'] as string ||
      req.headers['x-real-ip'] as string ||
      req.connection.remoteAddress ||
      req.socket.remoteAddress ||
      'Unknown'
    ).split(',')[0].trim();
  }

  private async logToCriticalSecuritySystem(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): Promise<void> {
    try {
      // In a real implementation, this would send to external security monitoring
      // For now, we'll log to console and could integrate with services like:
      // - Splunk
      // - ELK Stack
      // - AWS CloudWatch
      // - Azure Monitor
      // - DataDog
      
      console.error('🚨 CRITICAL SECURITY EVENT:', {
        timestamp: new Date().toISOString(),
        action: entry.action,
        resource: entry.resource,
        userId: entry.userId,
        ipAddress: entry.ipAddress,
        details: entry.details
      });

      // Could also send alerts via:
      // - Email
      // - Slack
      // - PagerDuty
      // - SMS
    } catch (error) {
      console.error('Failed to log to critical security system:', error);
    }
  }

  private async logToFallbackSystem(
    entry: Omit<AuditLogEntry, 'id' | 'timestamp'>,
    originalError: any
  ): Promise<void> {
    try {
      // Fallback to file system logging
      const fs = await import('fs');
      const path = await import('path');
      
      const logDir = path.join(process.cwd(), 'logs', 'audit');
      const logFile = path.join(logDir, `audit-${new Date().toISOString().split('T')[0]}.log`);
      
      // Ensure directory exists
      if (!fs.existsSync(logDir)) {
        fs.mkdirSync(logDir, { recursive: true });
      }
      
      const logEntry = {
        timestamp: new Date().toISOString(),
        ...entry,
        _fallback: true,
        _originalError: originalError.message
      };
      
      fs.appendFileSync(logFile, JSON.stringify(logEntry) + '\n');
    } catch (fallbackError) {
      console.error('Failed to write to fallback audit log:', fallbackError);
    }
  }
}