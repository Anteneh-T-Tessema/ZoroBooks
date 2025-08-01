/**
 * Error Handling System Demo
 * 
 * This file demonstrates the comprehensive error handling system implemented in task 11:
 * - Custom error classes with proper categorization
 * - Retry mechanisms with exponential backoff
 * - Circuit breaker pattern for external services
 * - Fallback strategies for AI service failures
 * - Error monitoring and health checks
 */

import { 
  ValidationError, 
  AuthenticationError, 
  BusinessLogicError, 
  ExternalServiceError,
  ErrorCode 
} from '../errors/CustomErrors';
import { RetryMechanism, CircuitBreaker, ServiceCircuitBreakers, RetryConfigs } from '../utils/retryMechanism';
import { FallbackCategorizationService } from '../services/FallbackCategorizationService';
import { ErrorMonitoring, HealthCheckService } from '../utils/errorMonitoring';

async function demonstrateErrorHandling() {
  console.log('🚨 Aria Finance Core Accounting Engine - Error Handling Demo\n');

  // 1. Custom Error Classes Demo
  console.log('1. Custom Error Classes:');
  console.log('========================');
  
  try {
    throw new ValidationError('Invalid email format', { field: 'email', value: 'invalid-email' });
  } catch (error) {
    if (error instanceof ValidationError) {
      console.log(`✅ ValidationError caught: ${error.message}`);
      console.log(`   Code: ${error.code}, Status: ${error.statusCode}`);
      console.log(`   Context:`, error.context);
    }
  }

  try {
    throw new BusinessLogicError(
      'Journal entry must balance',
      { debits: 1000, credits: 900 },
      ErrorCode.UNBALANCED_JOURNAL_ENTRY
    );
  } catch (error) {
    if (error instanceof BusinessLogicError) {
      console.log(`✅ BusinessLogicError caught: ${error.message}`);
      console.log(`   Code: ${error.code}, Status: ${error.statusCode}`);
    }
  }
  console.log();

  // 2. Retry Mechanism Demo
  console.log('2. Retry Mechanism:');
  console.log('===================');
  
  let attemptCount = 0;
  const unreliableService = async () => {
    attemptCount++;
    console.log(`   Attempt ${attemptCount}: Calling unreliable service...`);
    
    if (attemptCount < 3) {
      throw new Error('Service temporarily unavailable');
    }
    return 'Service call successful!';
  };

  try {
    const result = await RetryMechanism.execute(unreliableService, {
      maxAttempts: 3,
      baseDelay: 100,
      backoffFactor: 2,
      onRetry: (attempt, error) => {
        console.log(`   Retry ${attempt}: ${error.message}`);
      }
    });
    console.log(`✅ ${result}`);
  } catch (error) {
    console.log(`❌ Failed after retries: ${error instanceof Error ? error.message : error}`);
  }
  console.log();

  // 3. Circuit Breaker Demo
  console.log('3. Circuit Breaker Pattern:');
  console.log('===========================');
  
  const circuitBreaker = new CircuitBreaker({
    failureThreshold: 2,
    resetTimeout: 1000,
    monitoringPeriod: 5000
  });

  // Simulate service failures to open circuit
  console.log('   Simulating service failures...');
  for (let i = 0; i < 3; i++) {
    try {
      await circuitBreaker.execute(async () => {
        throw new Error('Service down');
      });
    } catch (error) {
      console.log(`   Failure ${i + 1}: Circuit state = ${circuitBreaker.getStatus().state}`);
    }
  }

  // Try to call service when circuit is open
  try {
    await circuitBreaker.execute(async () => 'Should not execute');
  } catch (error) {
    console.log(`✅ Circuit breaker blocked request: ${error instanceof Error ? error.message : error}`);
  }
  console.log();

  // 4. Service Circuit Breakers Demo
  console.log('4. Service Circuit Breakers:');
  console.log('============================');
  
  const plaidBreaker = ServiceCircuitBreakers.getBreaker('plaid-api');
  const aiBreaker = ServiceCircuitBreakers.getBreaker('ai-service');
  
  console.log('   Service circuit breaker status:');
  const allStatus = ServiceCircuitBreakers.getAllStatus();
  Object.entries(allStatus).forEach(([service, status]) => {
    console.log(`   ${service}: ${status.state} (failures: ${status.failures})`);
  });
  console.log();

  // 5. Fallback Categorization Demo
  console.log('5. Fallback Categorization Service:');
  console.log('===================================');
  
  const mockTransaction = {
    id: 'txn-demo',
    description: 'Office supplies from Staples',
    amount: -75.50,
    organization: { id: 'org-demo' }
  } as any;

  const mockAccounts = [
    { id: 'acc-supplies', name: 'Office Supplies', account_type: 'EXPENSE' },
    { id: 'acc-bank', name: 'Checking Account', account_type: 'ASSET' },
    { id: 'acc-misc', name: 'Miscellaneous Expense', account_type: 'EXPENSE' }
  ] as any[];

  try {
    const categorization = await FallbackCategorizationService.categorizeTransaction(
      mockTransaction,
      mockAccounts
    );
    
    console.log(`✅ Transaction categorized successfully:`);
    console.log(`   Suggested Account: ${categorization.suggestedAccount}`);
    console.log(`   Confidence: ${(categorization.confidence * 100).toFixed(1)}%`);
    console.log(`   Description: ${categorization.description}`);
    console.log(`   Journal Entries: ${categorization.journalEntries.length} entries`);
  } catch (error) {
    console.log(`❌ Categorization failed: ${error instanceof Error ? error.message : error}`);
  }

  const stats = FallbackCategorizationService.getCategorizationStats();
  console.log(`   Categorization rules: ${stats.totalRules} total, avg confidence: ${(stats.averageConfidence * 100).toFixed(1)}%`);
  console.log();

  // 6. Error Monitoring Demo
  console.log('6. Error Monitoring:');
  console.log('===================');
  
  // Simulate some errors for monitoring
  const errors = [
    new ValidationError('Invalid input'),
    new AuthenticationError('Token expired'),
    new BusinessLogicError('Account not found'),
    new ExternalServiceError('Plaid API error')
  ];

  errors.forEach(error => {
    ErrorMonitoring.recordError(error);
  });

  const metrics = ErrorMonitoring.getErrorMetrics();
  console.log(`   Total errors recorded: ${metrics.totalErrors}`);
  console.log(`   Operational errors: ${metrics.operationalErrors}`);
  console.log(`   System errors: ${metrics.systemErrors}`);
  console.log(`   Error rate: ${ErrorMonitoring.getErrorRate().toFixed(2)} errors/minute`);

  const commonErrors = ErrorMonitoring.getMostCommonErrors(3);
  console.log('   Most common errors:');
  commonErrors.forEach((error, index) => {
    console.log(`     ${index + 1}. ${error.code}: ${error.count} occurrences (${error.percentage.toFixed(1)}%)`);
  });
  console.log();

  // 7. Health Check Demo
  console.log('7. Health Check System:');
  console.log('=======================');
  
  // Register a custom health check
  HealthCheckService.registerCheck('demo-service', async () => {
    // Simulate a service check
    return Math.random() > 0.2; // 80% chance of being healthy
  });

  try {
    const healthResult = await HealthCheckService.runHealthChecks();
    console.log(`✅ Overall system status: ${healthResult.status.toUpperCase()}`);
    console.log(`   Error rate: ${healthResult.metrics.errorRate.toFixed(2)} errors/minute`);
    console.log(`   Memory usage: ${Math.round(healthResult.metrics.memoryUsage.heapUsed / 1024 / 1024)}MB`);
    console.log(`   Uptime: ${Math.round(healthResult.metrics.uptime)}s`);
    
    console.log('   Service status:');
    Object.entries(healthResult.services).forEach(([service, status]) => {
      console.log(`     ${service}: ${status.status.toUpperCase()} (${status.responseTime}ms)`);
    });
  } catch (error) {
    console.log(`❌ Health check failed: ${error instanceof Error ? error.message : error}`);
  }
  console.log();

  // 8. Error Handling Best Practices Summary
  console.log('8. Error Handling Features Summary:');
  console.log('===================================');
  console.log('✅ Custom error classes with proper HTTP status codes');
  console.log('✅ Centralized error handling middleware');
  console.log('✅ Retry mechanisms with exponential backoff');
  console.log('✅ Circuit breaker pattern for external services');
  console.log('✅ Fallback strategies for service failures');
  console.log('✅ Comprehensive error monitoring and metrics');
  console.log('✅ Health check system with service monitoring');
  console.log('✅ Audit logging integration for security events');
  console.log('✅ Async error handling with proper propagation');
  console.log('✅ Environment-aware error responses');
  console.log();

  console.log('🚨 Error handling demo completed successfully!');
}

// Run the demo if this file is executed directly
if (require.main === module) {
  demonstrateErrorHandling().catch(console.error);
}

export { demonstrateErrorHandling };