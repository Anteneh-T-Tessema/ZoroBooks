import { AuditLogger, AuditLogEntry } from '../auditLogger';

describe('AuditLogger', () => {
  beforeEach(() => {
    AuditLogger.clearLogs();
  });

  describe('log', () => {
    it('should log audit entry successfully', async () => {
      const entry: AuditLogEntry = {
        userId: 'user-123',
        organizationId: 'org-456',
        action: 'create',
        resource: 'journal_entry',
        resourceId: 'entry-789',
        success: true,
        timestamp: new Date()
      };

      await AuditLogger.log(entry);

      const logs = AuditLogger.getLogs();
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        userId: 'user-123',
        organizationId: 'org-456',
        action: 'create',
        resource: 'journal_entry',
        resourceId: 'entry-789',
        success: true
      });
      expect(logs[0].timestamp).toBeInstanceOf(Date);
    });

    it('should set timestamp automatically', async () => {
      const entry: AuditLogEntry = {
        action: 'test',
        resource: 'test_resource',
        success: true,
        timestamp: new Date() // This should be overridden
      };

      const beforeLog = new Date();
      await AuditLogger.log(entry);
      const afterLog = new Date();

      const logs = AuditLogger.getLogs();
      expect(logs[0].timestamp!.getTime()).toBeGreaterThanOrEqual(beforeLog.getTime());
      expect(logs[0].timestamp!.getTime()).toBeLessThanOrEqual(afterLog.getTime());
    });
  });

  describe('logFinancialTransaction', () => {
    it('should log financial transaction with correct format', async () => {
      await AuditLogger.logFinancialTransaction(
        'user-123',
        'org-456',
        'create_journal_entry',
        'transaction-789',
        1000.50,
        '192.168.1.1'
      );

      const logs = AuditLogger.getLogs();
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        userId: 'user-123',
        organizationId: 'org-456',
        action: 'create_journal_entry',
        resource: 'financial_transaction',
        resourceId: 'transaction-789',
        details: { amount: 1000.50 },
        ipAddress: '192.168.1.1',
        success: true
      });
    });
  });

  describe('logAuthEvent', () => {
    it('should log successful login', async () => {
      await AuditLogger.logAuthEvent(
        'user-123',
        'login',
        true,
        '192.168.1.1',
        'Mozilla/5.0'
      );

      const logs = AuditLogger.getLogs();
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        userId: 'user-123',
        action: 'login',
        resource: 'authentication',
        ipAddress: '192.168.1.1',
        userAgent: 'Mozilla/5.0',
        success: true
      });
    });

    it('should log failed login with error message', async () => {
      await AuditLogger.logAuthEvent(
        undefined,
        'failed_login',
        false,
        '192.168.1.1',
        'Mozilla/5.0',
        'Invalid credentials'
      );

      const logs = AuditLogger.getLogs();
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        userId: undefined,
        action: 'failed_login',
        resource: 'authentication',
        ipAddress: '192.168.1.1',
        userAgent: 'Mozilla/5.0',
        success: false,
        errorMessage: 'Invalid credentials'
      });
    });
  });

  describe('logDataAccess', () => {
    it('should log data access event', async () => {
      await AuditLogger.logDataAccess(
        'user-123',
        'org-456',
        'chart_of_account',
        'account-789',
        'read',
        true,
        '192.168.1.1'
      );

      const logs = AuditLogger.getLogs();
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        userId: 'user-123',
        organizationId: 'org-456',
        action: 'read',
        resource: 'chart_of_account',
        resourceId: 'account-789',
        ipAddress: '192.168.1.1',
        success: true
      });
    });

    it('should log failed data access with error', async () => {
      await AuditLogger.logDataAccess(
        'user-123',
        'org-456',
        'chart_of_account',
        'account-789',
        'delete',
        false,
        '192.168.1.1',
        'Account has existing transactions'
      );

      const logs = AuditLogger.getLogs();
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        userId: 'user-123',
        organizationId: 'org-456',
        action: 'delete',
        resource: 'chart_of_account',
        resourceId: 'account-789',
        ipAddress: '192.168.1.1',
        success: false,
        errorMessage: 'Account has existing transactions'
      });
    });
  });

  describe('logSecurityEvent', () => {
    it('should log security event with details', async () => {
      await AuditLogger.logSecurityEvent(
        'user-123',
        'rate_limit_exceeded',
        { 
          endpoint: '/api/journal-entries',
          attempts: 101 
        },
        '192.168.1.1',
        false
      );

      const logs = AuditLogger.getLogs();
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        userId: 'user-123',
        action: 'rate_limit_exceeded',
        resource: 'security',
        details: {
          endpoint: '/api/journal-entries',
          attempts: 101
        },
        ipAddress: '192.168.1.1',
        success: false
      });
    });
  });

  describe('multiple logs', () => {
    it('should maintain multiple log entries', async () => {
      await AuditLogger.logAuthEvent('user-1', 'login', true);
      await AuditLogger.logDataAccess('user-1', 'org-1', 'account', 'acc-1', 'read', true);
      await AuditLogger.logFinancialTransaction('user-1', 'org-1', 'create', 'txn-1');

      const logs = AuditLogger.getLogs();
      expect(logs).toHaveLength(3);
      expect(logs[0].action).toBe('login');
      expect(logs[1].action).toBe('read');
      expect(logs[2].action).toBe('create');
    });
  });

  describe('clearLogs', () => {
    it('should clear all logs', async () => {
      await AuditLogger.log({
        action: 'test',
        resource: 'test',
        success: true,
        timestamp: new Date()
      });

      expect(AuditLogger.getLogs()).toHaveLength(1);
      
      AuditLogger.clearLogs();
      
      expect(AuditLogger.getLogs()).toHaveLength(0);
    });
  });
});