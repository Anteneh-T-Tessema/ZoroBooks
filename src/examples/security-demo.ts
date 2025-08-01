/**
 * Security Features Demo
 * 
 * This file demonstrates the security features implemented in task 10:
 * - Data encryption for sensitive information
 * - Audit logging for security events
 * - Security configuration validation
 */

import { EncryptionUtils } from '../utils/encryption';
import { AuditLogger } from '../utils/auditLogger';
import { SecurityConfigManager } from '../config/security';

async function demonstrateSecurityFeatures() {
  console.log('🔒 Aria Finance Core Accounting Engine - Security Features Demo\n');

  // 1. Data Encryption Demo
  console.log('1. Data Encryption:');
  console.log('==================');
  
  const sensitiveData = 'plaid_access_token_abcdef123456789';
  console.log(`Original data: ${sensitiveData}`);
  
  const encrypted = EncryptionUtils.encrypt(sensitiveData);
  console.log(`Encrypted data: ${encrypted}`);
  
  const decrypted = EncryptionUtils.decrypt(encrypted);
  console.log(`Decrypted data: ${decrypted}`);
  console.log(`Data integrity: ${sensitiveData === decrypted ? '✅ Verified' : '❌ Failed'}\n`);

  // 2. Audit Logging Demo
  console.log('2. Audit Logging:');
  console.log('=================');
  
  // Log various types of events
  await AuditLogger.logAuthEvent('user-123', 'login', true, '192.168.1.1', 'Mozilla/5.0');
  
  await AuditLogger.logFinancialTransaction(
    'user-123',
    'org-456', 
    'create_journal_entry',
    'entry-789',
    1500.00,
    '192.168.1.1'
  );
  
  await AuditLogger.logSecurityEvent(
    'user-123',
    'encryption_key_rotation',
    { previousKeyId: 'key-001', newKeyId: 'key-002' },
    '192.168.1.1'
  );
  
  const logs = AuditLogger.getLogs();
  console.log(`Total audit logs created: ${logs.length}`);
  console.log('Recent audit logs:');
  logs.slice(-3).forEach((log, index) => {
    console.log(`  ${index + 1}. ${log.action} - ${log.resource} (${log.success ? 'SUCCESS' : 'FAILED'})`);
  });
  console.log();

  // 3. Security Configuration Demo
  console.log('3. Security Configuration:');
  console.log('==========================');
  
  const config = SecurityConfigManager.getConfig();
  console.log(`SSL Enabled: ${config.ssl.enabled ? '✅ Yes' : '⚠️  No'}`);
  console.log(`Encryption Key Length: ${config.encryption.key.length} characters`);
  console.log(`Rate Limit (General): ${config.rateLimit.max} requests per window`);
  console.log(`Rate Limit (Auth): ${config.rateLimit.authMax} requests per window`);
  console.log(`Rate Limit (Financial): ${config.rateLimit.financialMax} requests per window`);
  
  const validation = SecurityConfigManager.validateConfig();
  console.log(`Configuration Valid: ${validation.isValid ? '✅ Yes' : '⚠️  No'}`);
  
  if (!validation.isValid) {
    console.log('Configuration Issues:');
    validation.errors.forEach(error => console.log(`  - ${error}`));
  }
  console.log();

  // 4. Encryption Validation Demo
  console.log('4. Encryption Setup Validation:');
  console.log('===============================');
  
  const encryptionValid = EncryptionUtils.validateEncryptionSetup();
  console.log(`Encryption Setup: ${encryptionValid ? '✅ Valid' : '⚠️  Needs attention'}`);
  
  if (!encryptionValid) {
    console.log('⚠️  Recommendation: Set ENCRYPTION_KEY environment variable with a secure 32+ character key');
  }
  console.log();

  // 5. Security Best Practices Summary
  console.log('5. Security Features Summary:');
  console.log('=============================');
  console.log('✅ AES-256 encryption for sensitive data (Plaid tokens)');
  console.log('✅ Comprehensive audit logging for all financial operations');
  console.log('✅ Rate limiting (general, auth, and financial endpoints)');
  console.log('✅ Security headers (helmet.js integration)');
  console.log('✅ Request sanitization (XSS protection)');
  console.log('✅ HTTPS/TLS support configuration');
  console.log('✅ Environment-based security configuration');
  console.log('✅ Security validation and monitoring');
  console.log();

  console.log('🔒 Security demo completed successfully!');
}

// Run the demo if this file is executed directly
if (require.main === module) {
  demonstrateSecurityFeatures().catch(console.error);
}

export { demonstrateSecurityFeatures };