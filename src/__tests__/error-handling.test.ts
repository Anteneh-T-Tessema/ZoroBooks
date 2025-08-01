import request from 'supertest';
import express from 'express';
import { ErrorHandler, asyncHandler } from '../middleware/errorHandler';
import { 
  ValidationError, 
  AuthenticationError, 
  BusinessLogicError, 
  ExternalServiceError,
  ErrorCode 
} from '../errors/CustomErrors';
import { RetryMechanism, CircuitBreaker, ServiceCircuitBreakers } from '../utils/retryMechanism';
import { FallbackCategorizationService } from '../services/FallbackCategorizationService';

describe('Error Handling System', () => {
  let app: express.Application;

  beforeEach(() => {
    app = express();
    app.use(express.json());
  });

  describe('Custom Error Classes', () => {
    it('should create ValidationError with correct properties', () => {
      const error = new ValidationError('Invalid input', { field: 'email' });
      
      expect(error.code).toBe(ErrorCode.VALIDATION_ERROR);
      expect(error.statusCode).toBe(400);
      expect(error.isOperational).toBe(true);
      expect(error.context).toEqual({ field: 'email' });
      expect(error.timestamp).toBeInstanceOf(Date);
    });

    it('should create AuthenticationError with correct properties', () => {
      const error = new AuthenticationError('Token expired');
      
      expect(error.code).toBe(ErrorCode.AUTHENTICATION_REQUIRED);
      expect(error.statusCode).toBe(401);
      expect(error.isOperational).toBe(true);
    });

    it('should create BusinessLogicError with correct properties', () => {
      const error = new BusinessLogicError(
        'Unbalanced journal entry',
        { debits: 100, credits: 90 },
        ErrorCode.UNBALANCED_JOURNAL_ENTRY
      );
      
      expect(error.code).toBe(ErrorCode.UNBALANCED_JOURNAL_ENTRY);
      expect(error.statusCode).toBe(422);
      expect(error.context).toEqual({ debits: 100, credits: 90 });
    });

    it('should serialize error to JSON correctly', () => {
      const error = new ValidationError('Test error', { test: true });
      const json = error.toJSON();
      
      expect(json).toHaveProperty('name', 'ValidationError');
      expect(json).toHaveProperty('message', 'Test error');
      expect(json).toHaveProperty('code', ErrorCode.VALIDATION_ERROR);
      expect(json).toHaveProperty('statusCode', 400);
      expect(json).toHaveProperty('timestamp');
      expect(json).toHaveProperty('context', { test: true });
    });
  });

  describe('ErrorHandler Middleware', () => {
    beforeEach(() => {
      app.use('/test-validation', (req, res, next) => {
        throw new ValidationError('Invalid data', { field: 'name' });
      });

      app.use('/test-auth', (req, res, next) => {
        throw new AuthenticationError('Token required');
      });

      app.use('/test-business', (req, res, next) => {
        throw new BusinessLogicError('Business rule violated');
      });

      app.use('/test-unknown', (req, res, next) => {
        throw new Error('Unknown error');
      });

      app.use(ErrorHandler.handle);
    });

    it('should handle ValidationError correctly', async () => {
      const response = await request(app)
        .get('/test-validation')
        .expect(400);

      expect(response.body.error).toHaveProperty('code', ErrorCode.VALIDATION_ERROR);
      expect(response.body.error).toHaveProperty('message', 'Invalid data');
      expect(response.body.error).toHaveProperty('details', { field: 'name' });
      expect(response.body.error).toHaveProperty('timestamp');
      expect(response.body.error).toHaveProperty('requestId');
    });

    it('should handle AuthenticationError correctly', async () => {
      const response = await request(app)
        .get('/test-auth')
        .expect(401);

      expect(response.body.error).toHaveProperty('code', ErrorCode.AUTHENTICATION_REQUIRED);
      expect(response.body.error).toHaveProperty('message', 'Token required');
    });

    it('should handle BusinessLogicError correctly', async () => {
      const response = await request(app)
        .get('/test-business')
        .expect(422);

      expect(response.body.error).toHaveProperty('code', ErrorCode.BUSINESS_RULE_VIOLATION);
      expect(response.body.error).toHaveProperty('message', 'Business rule violated');
    });

    it('should convert unknown errors to BaseError', async () => {
      const response = await request(app)
        .get('/test-unknown')
        .expect(500);

      expect(response.body.error).toHaveProperty('code', ErrorCode.INTERNAL_ERROR);
      expect(response.body.error).toHaveProperty('message', 'An unexpected error occurred');
    });

    it('should include stack trace in development mode', async () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      const response = await request(app)
        .get('/test-validation')
        .expect(400);

      expect(response.body.error).toHaveProperty('stack');

      process.env.NODE_ENV = originalEnv;
    });

    it('should not include stack trace in production mode', async () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      const response = await request(app)
        .get('/test-validation')
        .expect(400);

      expect(response.body.error).not.toHaveProperty('stack');

      process.env.NODE_ENV = originalEnv;
    });
  });

  describe('AsyncHandler', () => {
    beforeEach(() => {
      app.get('/async-success', asyncHandler(async (req, res) => {
        await new Promise(resolve => setTimeout(resolve, 10));
        res.json({ success: true });
      }));

      app.get('/async-error', asyncHandler(async (req, res) => {
        await new Promise(resolve => setTimeout(resolve, 10));
        throw new ValidationError('Async validation error');
      }));

      app.use(ErrorHandler.handle);
    });

    it('should handle successful async operations', async () => {
      const response = await request(app)
        .get('/async-success')
        .expect(200);

      expect(response.body).toEqual({ success: true });
    });

    it('should catch async errors and pass to error handler', async () => {
      const response = await request(app)
        .get('/async-error')
        .expect(400);

      expect(response.body.error).toHaveProperty('code', ErrorCode.VALIDATION_ERROR);
      expect(response.body.error).toHaveProperty('message', 'Async validation error');
    });
  });

  describe('RetryMechanism', () => {
    it('should retry failed operations', async () => {
      let attempts = 0;
      const failingFunction = async () => {
        attempts++;
        if (attempts < 3) {
          throw new Error('Temporary failure');
        }
        return 'success';
      };

      const result = await RetryMechanism.execute(failingFunction, {
        maxAttempts: 3,
        baseDelay: 10,
        backoffFactor: 1
      });

      expect(result).toBe('success');
      expect(attempts).toBe(3);
    });

    it('should throw error after max attempts', async () => {
      let attempts = 0;
      const alwaysFailingFunction = async () => {
        attempts++;
        throw new Error('Always fails');
      };

      await expect(
        RetryMechanism.execute(alwaysFailingFunction, {
          maxAttempts: 2,
          baseDelay: 10,
          backoffFactor: 1
        })
      ).rejects.toThrow('Operation failed after 2 attempts');

      expect(attempts).toBe(2);
    });

    it('should not retry when retry condition is false', async () => {
      let attempts = 0;
      const failingFunction = async () => {
        attempts++;
        throw new Error('Client error');
      };

      await expect(
        RetryMechanism.execute(failingFunction, {
          maxAttempts: 3,
          baseDelay: 10,
          retryCondition: (error) => !error.message.includes('Client error')
        })
      ).rejects.toThrow('Client error');

      expect(attempts).toBe(1);
    });
  });

  describe('CircuitBreaker', () => {
    it('should allow requests when circuit is closed', async () => {
      const circuitBreaker = new CircuitBreaker({
        failureThreshold: 3,
        resetTimeout: 1000,
        monitoringPeriod: 5000
      });

      const result = await circuitBreaker.execute(async () => 'success');
      expect(result).toBe('success');
      expect(circuitBreaker.getStatus().state).toBe('CLOSED');
    });

    it('should open circuit after failure threshold', async () => {
      const circuitBreaker = new CircuitBreaker({
        failureThreshold: 2,
        resetTimeout: 1000,
        monitoringPeriod: 5000
      });

      // Cause failures to reach threshold
      for (let i = 0; i < 2; i++) {
        try {
          await circuitBreaker.execute(async () => {
            throw new Error('Service failure');
          });
        } catch (error) {
          // Expected to fail
        }
      }

      expect(circuitBreaker.getStatus().state).toBe('OPEN');

      // Next request should be rejected immediately
      await expect(
        circuitBreaker.execute(async () => 'should not execute')
      ).rejects.toThrow('Circuit breaker is OPEN');
    });

    it('should transition to half-open after reset timeout', async () => {
      const circuitBreaker = new CircuitBreaker({
        failureThreshold: 1,
        resetTimeout: 50, // Short timeout for testing
        monitoringPeriod: 5000
      });

      // Cause failure to open circuit
      try {
        await circuitBreaker.execute(async () => {
          throw new Error('Service failure');
        });
      } catch (error) {
        // Expected to fail
      }

      expect(circuitBreaker.getStatus().state).toBe('OPEN');

      // Wait for reset timeout
      await new Promise(resolve => setTimeout(resolve, 60));

      // Next request should transition to half-open
      const result = await circuitBreaker.execute(async () => 'success');
      expect(result).toBe('success');
      expect(circuitBreaker.getStatus().state).toBe('CLOSED');
    });
  });

  describe('FallbackCategorizationService', () => {
    const mockTransaction = {
      id: 'txn-123',
      description: 'Office supplies purchase',
      amount: -50.00,
      organization: { id: 'org-123' }
    } as any;

    const mockAccounts = [
      {
        id: 'acc-expense',
        name: 'Office Supplies',
        account_type: 'EXPENSE'
      },
      {
        id: 'acc-bank',
        name: 'Checking Account',
        account_type: 'ASSET'
      }
    ] as any[];

    it('should categorize transaction using rules', async () => {
      const result = await FallbackCategorizationService.categorizeTransaction(
        mockTransaction,
        mockAccounts
      );

      expect(result.suggestedAccount).toBe('acc-expense');
      expect(result.confidence).toBeGreaterThan(0);
      expect(result.journalEntries).toHaveLength(2);
      expect(result.journalEntries[0]).toHaveProperty('debit', 50);
      expect(result.journalEntries[1]).toHaveProperty('credit', 50);
    });

    it('should provide categorization statistics', () => {
      const stats = FallbackCategorizationService.getCategorizationStats();
      
      expect(stats).toHaveProperty('totalRules');
      expect(stats).toHaveProperty('rulesByType');
      expect(stats).toHaveProperty('averageConfidence');
      expect(stats.totalRules).toBeGreaterThan(0);
    });

    it('should allow adding custom rules', () => {
      const initialStats = FallbackCategorizationService.getCategorizationStats();
      
      FallbackCategorizationService.addCustomRule({
        patterns: ['test pattern'],
        accountType: 'EXPENSE',
        confidence: 0.8,
        description: 'Test rule'
      });

      const newStats = FallbackCategorizationService.getCategorizationStats();
      expect(newStats.totalRules).toBe(initialStats.totalRules + 1);
    });
  });
});