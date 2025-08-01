import { MikroORM } from '@mikro-orm/core';

export interface AuditLogEntry {
  userId?: string;
  organizationId?: string;
  action: string;
  resource: string;
  resourceId?: string;
  details?: any;
  ipAddress?: string;
  userAgent?: string;
  timestamp?: Date;
  success: boolean;
  errorMessage?: string;
}

export class AuditLogger {
  private static logs: AuditLogEntry[] = [];
  
  /**
   * Logs an audit event
   * @param entry - The audit log entry
   */
  static async log(entry: AuditLogEntry): Promise<void> {
    const logEntry: AuditLogEntry = {
      ...entry,
      timestamp: entry.timestamp || new Date(),
    };
    
    // Store in memory for now - in production, this should go to a dedicated audit log table
    this.logs.push(logEntry);
    
    // Also log to console with structured format
    console.log(JSON.stringify({
      level: 'AUDIT',
      timestamp: logEntry.timestamp!.toISOString(),
      userId: logEntry.userId,
      organizationId: logEntry.organizationId,
      action: logEntry.action,
      resource: logEntry.resource,
      resourceId: logEntry.resourceId,
      success: logEntry.success,
      ipAddress: logEntry.ipAddress,
      details: logEntry.details,
      errorMessage: logEntry.errorMessage
    }));
  }

  /**
   * Logs a successful financial transaction
   */
  static async logFinancialTransaction(
    userId: string,
    organizationId: string,
    action: string,
    transactionId: string,
    amount?: number,
    ipAddress?: string
  ): Promise<void> {
    await this.log({
      userId,
      organizationId,
      action,
      resource: 'financial_transaction',
      resourceId: transactionId,
      details: { amount },
      ipAddress,
      success: true
    });
  }

  /**
   * Logs authentication events
   */
  static async logAuthEvent(
    userId: string | undefined,
    action: 'login' | 'logout' | 'failed_login' | 'token_refresh',
    success: boolean,
    ipAddress?: string,
    userAgent?: string,
    errorMessage?: string
  ): Promise<void> {
    await this.log({
      userId,
      action,
      resource: 'authentication',
      ipAddress,
      userAgent,
      success,
      errorMessage
    });
  }

  /**
   * Logs data access events
   */
  static async logDataAccess(
    userId: string,
    organizationId: string,
    resource: string,
    resourceId: string,
    action: 'read' | 'create' | 'update' | 'delete',
    success: boolean,
    ipAddress?: string,
    errorMessage?: string
  ): Promise<void> {
    await this.log({
      userId,
      organizationId,
      action,
      resource,
      resourceId,
      ipAddress,
      success,
      errorMessage
    });
  }

  /**
   * Logs security events
   */
  static async logSecurityEvent(
    userId: string | undefined,
    action: string,
    details: any,
    ipAddress?: string,
    success: boolean = true
  ): Promise<void> {
    await this.log({
      userId,
      action,
      resource: 'security',
      details,
      ipAddress,
      success
    });
  }

  /**
   * Gets audit logs (for testing/debugging - in production this should query the database)
   */
  static getLogs(): AuditLogEntry[] {
    return [...this.logs];
  }

  /**
   * Clears audit logs (for testing)
   */
  static clearLogs(): void {
    this.logs = [];
  }
}