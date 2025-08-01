/**
 * Custom Error Classes for the Core Accounting Engine
 * 
 * This file defines custom error types that provide better error categorization
 * and handling throughout the application.
 */

export enum ErrorCode {
  // Validation Errors (400)
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  INVALID_INPUT = 'INVALID_INPUT',
  MISSING_REQUIRED_FIELD = 'MISSING_REQUIRED_FIELD',
  INVALID_FORMAT = 'INVALID_FORMAT',

  // Authentication/Authorization Errors (401/403)
  AUTHENTICATION_REQUIRED = 'AUTHENTICATION_REQUIRED',
  INVALID_TOKEN = 'INVALID_TOKEN',
  TOKEN_EXPIRED = 'TOKEN_EXPIRED',
  INSUFFICIENT_PERMISSIONS = 'INSUFFICIENT_PERMISSIONS',
  ORGANIZATION_ACCESS_DENIED = 'ORGANIZATION_ACCESS_DENIED',

  // Business Logic Errors (422)
  BUSINESS_RULE_VIOLATION = 'BUSINESS_RULE_VIOLATION',
  UNBALANCED_JOURNAL_ENTRY = 'UNBALANCED_JOURNAL_ENTRY',
  ACCOUNT_HAS_TRANSACTIONS = 'ACCOUNT_HAS_TRANSACTIONS',
  DUPLICATE_TRANSACTION = 'DUPLICATE_TRANSACTION',
  INVALID_ACCOUNT_TYPE = 'INVALID_ACCOUNT_TYPE',
  POSTING_TO_INACTIVE_ACCOUNT = 'POSTING_TO_INACTIVE_ACCOUNT',

  // External Service Errors (502/503)
  EXTERNAL_SERVICE_ERROR = 'EXTERNAL_SERVICE_ERROR',
  PLAID_API_ERROR = 'PLAID_API_ERROR',
  AI_SERVICE_ERROR = 'AI_SERVICE_ERROR',
  BANK_CONNECTION_FAILED = 'BANK_CONNECTION_FAILED',

  // Database Errors (500)
  DATABASE_ERROR = 'DATABASE_ERROR',
  CONNECTION_ERROR = 'CONNECTION_ERROR',
  TRANSACTION_FAILED = 'TRANSACTION_FAILED',
  CONSTRAINT_VIOLATION = 'CONSTRAINT_VIOLATION',

  // Security Errors (403/429)
  RATE_LIMIT_EXCEEDED = 'RATE_LIMIT_EXCEEDED',
  IP_BLOCKED = 'IP_BLOCKED',
  ENCRYPTION_ERROR = 'ENCRYPTION_ERROR',
  SECURITY_VIOLATION = 'SECURITY_VIOLATION',

  // Not Found Errors (404)
  RESOURCE_NOT_FOUND = 'RESOURCE_NOT_FOUND',
  ACCOUNT_NOT_FOUND = 'ACCOUNT_NOT_FOUND',
  JOURNAL_ENTRY_NOT_FOUND = 'JOURNAL_ENTRY_NOT_FOUND',
  ORGANIZATION_NOT_FOUND = 'ORGANIZATION_NOT_FOUND',
  USER_NOT_FOUND = 'USER_NOT_FOUND',

  // Internal Errors (500)
  INTERNAL_ERROR = 'INTERNAL_ERROR',
  CONFIGURATION_ERROR = 'CONFIGURATION_ERROR',
  UNEXPECTED_ERROR = 'UNEXPECTED_ERROR'
}

/**
 * Base custom error class
 */
export abstract class BaseError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly isOperational: boolean;
  public readonly context?: any;
  public readonly timestamp: Date;

  constructor(
    message: string,
    code: ErrorCode,
    statusCode: number,
    isOperational: boolean = true,
    context?: any
  ) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.context = context;
    this.timestamp = new Date();

    // Maintains proper stack trace for where our error was thrown
    Error.captureStackTrace(this, this.constructor);
  }

  toJSON() {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      statusCode: this.statusCode,
      timestamp: this.timestamp.toISOString(),
      context: this.context
    };
  }
}

/**
 * Validation Error (400)
 */
export class ValidationError extends BaseError {
  constructor(message: string, context?: any, code: ErrorCode = ErrorCode.VALIDATION_ERROR) {
    super(message, code, 400, true, context);
  }
}

/**
 * Authentication Error (401)
 */
export class AuthenticationError extends BaseError {
  constructor(message: string, context?: any, code: ErrorCode = ErrorCode.AUTHENTICATION_REQUIRED) {
    super(message, code, 401, true, context);
  }
}

/**
 * Authorization Error (403)
 */
export class AuthorizationError extends BaseError {
  constructor(message: string, context?: any, code: ErrorCode = ErrorCode.INSUFFICIENT_PERMISSIONS) {
    super(message, code, 403, true, context);
  }
}

/**
 * Not Found Error (404)
 */
export class NotFoundError extends BaseError {
  constructor(message: string, context?: any, code: ErrorCode = ErrorCode.RESOURCE_NOT_FOUND) {
    super(message, code, 404, true, context);
  }
}

/**
 * Business Logic Error (422)
 */
export class BusinessLogicError extends BaseError {
  constructor(message: string, context?: any, code: ErrorCode = ErrorCode.BUSINESS_RULE_VIOLATION) {
    super(message, code, 422, true, context);
  }
}

/**
 * Rate Limit Error (429)
 */
export class RateLimitError extends BaseError {
  constructor(message: string, context?: any) {
    super(message, ErrorCode.RATE_LIMIT_EXCEEDED, 429, true, context);
  }
}

/**
 * External Service Error (502/503)
 */
export class ExternalServiceError extends BaseError {
  constructor(
    message: string, 
    context?: any, 
    code: ErrorCode = ErrorCode.EXTERNAL_SERVICE_ERROR,
    statusCode: number = 502
  ) {
    super(message, code, statusCode, true, context);
  }
}

/**
 * Database Error (500)
 */
export class DatabaseError extends BaseError {
  constructor(message: string, context?: any, code: ErrorCode = ErrorCode.DATABASE_ERROR) {
    super(message, code, 500, false, context);
  }
}

/**
 * Internal Server Error (500)
 */
export class InternalError extends BaseError {
  constructor(message: string, context?: any, code: ErrorCode = ErrorCode.INTERNAL_ERROR) {
    super(message, code, 500, false, context);
  }
}

/**
 * Security Error (403)
 */
export class SecurityError extends BaseError {
  constructor(message: string, context?: any, code: ErrorCode = ErrorCode.SECURITY_VIOLATION) {
    super(message, code, 403, true, context);
  }
}

/**
 * Configuration Error (500)
 */
export class ConfigurationError extends BaseError {
  constructor(message: string, context?: any) {
    super(message, ErrorCode.CONFIGURATION_ERROR, 500, false, context);
  }
}