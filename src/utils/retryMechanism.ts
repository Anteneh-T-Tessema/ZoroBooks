import { ExternalServiceError, ErrorCode } from '../errors/CustomErrors';

export interface RetryOptions {
  maxAttempts: number;
  baseDelay: number; // Base delay in milliseconds
  maxDelay: number; // Maximum delay in milliseconds
  backoffFactor: number; // Exponential backoff multiplier
  retryCondition?: (error: Error) => boolean;
  onRetry?: (attempt: number, error: Error) => void;
}

export interface CircuitBreakerOptions {
  failureThreshold: number; // Number of failures before opening circuit
  resetTimeout: number; // Time in ms before attempting to close circuit
  monitoringPeriod: number; // Time window for failure counting
}

/**
 * Retry mechanism with exponential backoff
 */
export class RetryMechanism {
  private static readonly DEFAULT_OPTIONS: RetryOptions = {
    maxAttempts: 3,
    baseDelay: 1000,
    maxDelay: 30000,
    backoffFactor: 2,
    retryCondition: (error: Error) => {
      // Retry on network errors, timeouts, and 5xx server errors
      return error.message.includes('timeout') ||
             error.message.includes('network') ||
             error.message.includes('ECONNRESET') ||
             error.message.includes('ENOTFOUND') ||
             (error as any).status >= 500;
    }
  };

  /**
   * Execute function with retry logic
   */
  static async execute<T>(
    fn: () => Promise<T>,
    options: Partial<RetryOptions> = {}
  ): Promise<T> {
    const opts = { ...this.DEFAULT_OPTIONS, ...options };
    let lastError: Error;

    for (let attempt = 1; attempt <= opts.maxAttempts; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error as Error;

        // Don't retry if condition is not met
        if (!opts.retryCondition!(lastError)) {
          throw lastError;
        }

        // Don't retry on last attempt
        if (attempt === opts.maxAttempts) {
          throw new ExternalServiceError(
            `Operation failed after ${opts.maxAttempts} attempts: ${lastError.message}`,
            {
              attempts: attempt,
              lastError: lastError.message,
              originalError: lastError.name
            },
            ErrorCode.EXTERNAL_SERVICE_ERROR
          );
        }

        // Calculate delay with exponential backoff
        const delay = Math.min(
          opts.baseDelay * Math.pow(opts.backoffFactor, attempt - 1),
          opts.maxDelay
        );

        // Add jitter to prevent thundering herd
        const jitteredDelay = delay + Math.random() * 1000;

        console.warn(`Attempt ${attempt} failed, retrying in ${Math.round(jitteredDelay)}ms:`, {
          error: lastError.message,
          attempt,
          maxAttempts: opts.maxAttempts
        });

        // Call retry callback if provided
        if (opts.onRetry) {
          opts.onRetry(attempt, lastError);
        }

        // Wait before retry
        await this.delay(jitteredDelay);
      }
    }

    throw lastError!;
  }

  /**
   * Delay utility
   */
  private static delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

/**
 * Circuit Breaker pattern implementation
 */
export class CircuitBreaker {
  private failures: number = 0;
  private lastFailureTime: number = 0;
  private state: 'CLOSED' | 'OPEN' | 'HALF_OPEN' = 'CLOSED';
  private readonly options: CircuitBreakerOptions;

  constructor(options: CircuitBreakerOptions) {
    this.options = options;
  }

  /**
   * Execute function with circuit breaker protection
   */
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === 'OPEN') {
      if (Date.now() - this.lastFailureTime > this.options.resetTimeout) {
        this.state = 'HALF_OPEN';
        console.log('Circuit breaker moving to HALF_OPEN state');
      } else {
        throw new ExternalServiceError(
          'Circuit breaker is OPEN - service temporarily unavailable',
          {
            state: this.state,
            failures: this.failures,
            lastFailureTime: new Date(this.lastFailureTime).toISOString()
          },
          ErrorCode.EXTERNAL_SERVICE_ERROR,
          503
        );
      }
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  /**
   * Handle successful execution
   */
  private onSuccess(): void {
    this.failures = 0;
    if (this.state === 'HALF_OPEN') {
      this.state = 'CLOSED';
      console.log('Circuit breaker moving to CLOSED state');
    }
  }

  /**
   * Handle failed execution
   */
  private onFailure(): void {
    this.failures++;
    this.lastFailureTime = Date.now();

    if (this.failures >= this.options.failureThreshold) {
      this.state = 'OPEN';
      console.warn(`Circuit breaker moving to OPEN state after ${this.failures} failures`);
    }
  }

  /**
   * Get current circuit breaker status
   */
  getStatus() {
    return {
      state: this.state,
      failures: this.failures,
      lastFailureTime: this.lastFailureTime ? new Date(this.lastFailureTime).toISOString() : null
    };
  }

  /**
   * Reset circuit breaker
   */
  reset(): void {
    this.failures = 0;
    this.lastFailureTime = 0;
    this.state = 'CLOSED';
    console.log('Circuit breaker manually reset to CLOSED state');
  }
}

/**
 * Service-specific circuit breakers
 */
export class ServiceCircuitBreakers {
  private static breakers = new Map<string, CircuitBreaker>();

  /**
   * Get or create circuit breaker for a service
   */
  static getBreaker(serviceName: string, options?: Partial<CircuitBreakerOptions>): CircuitBreaker {
    if (!this.breakers.has(serviceName)) {
      const defaultOptions: CircuitBreakerOptions = {
        failureThreshold: 5,
        resetTimeout: 60000, // 1 minute
        monitoringPeriod: 300000 // 5 minutes
      };

      this.breakers.set(
        serviceName,
        new CircuitBreaker({ ...defaultOptions, ...options })
      );
    }

    return this.breakers.get(serviceName)!;
  }

  /**
   * Get status of all circuit breakers
   */
  static getAllStatus(): Record<string, any> {
    const status: Record<string, any> = {};
    
    for (const [serviceName, breaker] of this.breakers.entries()) {
      status[serviceName] = breaker.getStatus();
    }

    return status;
  }

  /**
   * Reset all circuit breakers
   */
  static resetAll(): void {
    for (const breaker of this.breakers.values()) {
      breaker.reset();
    }
    console.log('All circuit breakers reset');
  }
}

/**
 * Predefined retry configurations for different services
 */
export const RetryConfigs = {
  PLAID_API: {
    maxAttempts: 3,
    baseDelay: 2000,
    maxDelay: 10000,
    backoffFactor: 2,
    retryCondition: (error: Error) => {
      // Retry on network errors and 5xx responses, but not on 4xx client errors
      return !error.message.includes('400') &&
             !error.message.includes('401') &&
             !error.message.includes('403') &&
             !error.message.includes('404');
    }
  },

  AI_SERVICE: {
    maxAttempts: 2,
    baseDelay: 1000,
    maxDelay: 5000,
    backoffFactor: 2,
    retryCondition: (error: Error) => {
      return error.message.includes('timeout') || 
             error.message.includes('503') ||
             error.message.includes('502');
    }
  },

  DATABASE: {
    maxAttempts: 3,
    baseDelay: 500,
    maxDelay: 5000,
    backoffFactor: 2,
    retryCondition: (error: Error) => {
      return error.message.includes('connection') ||
             error.message.includes('timeout') ||
             error.message.includes('ECONNRESET');
    }
  }
};