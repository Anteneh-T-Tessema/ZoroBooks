import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { logger, LogCategory, LogLevel, LogContext } from '../utils/logger';
import { performanceMonitor } from '../utils/performanceMonitor';

// Extend Express Request to include logging context
declare global {
  namespace Express {
    interface Request {
      requestId: string;
      startTime: number;
      logger: any; // Child logger with request context
    }
  }
}

export interface RequestLogConfig {
  logLevel: LogLevel;
  logBody: boolean;
  logHeaders: boolean;
  logQuery: boolean;
  sensitiveHeaders: string[];
  sensitiveBodyFields: string[];
  maxBodySize: number;
  skipPaths: string[];
  skipMethods: string[];
}

const DEFAULT_CONFIG: RequestLogConfig = {
  logLevel: LogLevel.INFO,
  logBody: false,
  logHeaders: false,
  logQuery: true,
  sensitiveHeaders: ['authorization', 'cookie', 'x-api-key'],
  sensitiveBodyFields: ['password', 'token', 'secret', 'plaid_access_token'],
  maxBodySize: 10000, // 10KB
  skipPaths: ['/health', '/metrics'],
  skipMethods: ['OPTIONS']
};

/**
 * Request logging middleware with structured logging
 */
export class RequestLogger {
  private config: RequestLogConfig;

  constructor(config: Partial<RequestLogConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Main request logging middleware
   */
  middleware = (req: Request, res: Response, next: NextFunction): void => {
    // Skip logging for certain paths and methods
    if (this.shouldSkipLogging(req)) {
      return next();
    }

    // Generate request ID and start timing
    req.requestId = uuidv4();
    req.startTime = Date.now();

    // Create child logger with request context
    const requestContext: LogContext = {
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      userId: (req as any).user?.id,
      organizationId: (req as any).organization?.id
    };

    req.logger = logger.child(requestContext);

    // Start performance timer
    const timerId = performanceMonitor.startTimer('api_response_time', requestContext);

    // Log incoming request
    this.logIncomingRequest(req);

    // Override res.json and res.send to capture response
    const originalJson = res.json;
    const originalSend = res.send;

    res.json = function(body: any) {
      res.locals.responseBody = body;
      return originalJson.call(this, body);
    };

    res.send = function(body: any) {
      res.locals.responseBody = body;
      return originalSend.call(this, body);
    };

    // Log response when request finishes
    res.on('finish', () => {
      const duration = performanceMonitor.endTimer(timerId, {
        ...requestContext,
        statusCode: res.statusCode
      });

      this.logOutgoingResponse(req, res, duration);
    });

    // Log errors if request is aborted
    res.on('close', () => {
      if (!res.writableEnded) {
        performanceMonitor.endTimer(timerId, {
          ...requestContext,
          aborted: true
        });

        req.logger.warn(LogCategory.API, 'Request aborted by client', {
          duration: Date.now() - req.startTime
        });
      }
    });

    next();
  };

  /**
   * Check if request should be skipped from logging
   */
  private shouldSkipLogging(req: Request): boolean {
    return this.config.skipPaths.includes(req.path) || 
           this.config.skipMethods.includes(req.method);
  }

  /**
   * Log incoming request
   */
  private logIncomingRequest(req: Request): void {
    const logData: any = {
      type: 'REQUEST_START',
      method: req.method,
      url: req.originalUrl,
      path: req.path,
      httpVersion: req.httpVersion,
      contentLength: req.get('Content-Length'),
      contentType: req.get('Content-Type')
    };

    // Add query parameters if enabled
    if (this.config.logQuery && Object.keys(req.query).length > 0) {
      logData.query = this.sanitizeObject(req.query, []);
    }

    // Add headers if enabled
    if (this.config.logHeaders) {
      logData.headers = this.sanitizeObject(req.headers, this.config.sensitiveHeaders);
    }

    // Add body if enabled and present
    if (this.config.logBody && req.body) {
      const bodyString = JSON.stringify(req.body);
      if (bodyString.length <= this.config.maxBodySize) {
        logData.body = this.sanitizeObject(req.body, this.config.sensitiveBodyFields);
      } else {
        logData.bodyTruncated = true;
        logData.bodySize = bodyString.length;
      }
    }

    req.logger.http('Incoming request', undefined, logData);
  }

  /**
   * Log outgoing response
   */
  private logOutgoingResponse(req: Request, res: Response, duration: number): void {
    const logData: any = {
      type: 'REQUEST_END',
      statusCode: res.statusCode,
      statusMessage: res.statusMessage,
      duration,
      contentLength: res.get('Content-Length'),
      contentType: res.get('Content-Type')
    };

    // Add response body if enabled and present
    if (this.config.logBody && res.locals.responseBody) {
      const bodyString = JSON.stringify(res.locals.responseBody);
      if (bodyString.length <= this.config.maxBodySize) {
        logData.responseBody = res.locals.responseBody;
      } else {
        logData.responseBodyTruncated = true;
        logData.responseBodySize = bodyString.length;
      }
    }

    // Determine log level based on status code
    let logLevel = LogLevel.INFO;
    if (res.statusCode >= 500) {
      logLevel = LogLevel.ERROR;
    } else if (res.statusCode >= 400) {
      logLevel = LogLevel.WARN;
    }

    const message = `${req.method} ${req.path} ${res.statusCode} - ${duration}ms`;
    req.logger.log(logLevel, LogCategory.API, message, undefined, undefined, logData);

    // Record additional performance metrics
    if (res.statusCode >= 400) {
      performanceMonitor.recordMetric('api_error_count', 1, 'count', {
        statusCode: res.statusCode,
        method: req.method,
        path: req.path
      });
    }

    // Log slow requests
    if (duration > 1000) {
      req.logger.warn(LogCategory.PERFORMANCE, `Slow request detected: ${duration}ms`, {
        threshold: 1000
      });
    }
  }

  /**
   * Sanitize object by removing or masking sensitive fields
   */
  private sanitizeObject(obj: any, sensitiveFields: string[]): any {
    if (!obj || typeof obj !== 'object') {
      return obj;
    }

    const sanitized: any = Array.isArray(obj) ? [] : {};

    for (const [key, value] of Object.entries(obj)) {
      const lowerKey = key.toLowerCase();
      
      if (sensitiveFields.some(field => lowerKey.includes(field.toLowerCase()))) {
        sanitized[key] = '[REDACTED]';
      } else if (typeof value === 'object' && value !== null) {
        sanitized[key] = this.sanitizeObject(value, sensitiveFields);
      } else {
        sanitized[key] = value;
      }
    }

    return sanitized;
  }

  /**
   * Create middleware with custom configuration
   */
  static create(config: Partial<RequestLogConfig> = {}) {
    const requestLogger = new RequestLogger(config);
    return requestLogger.middleware;
  }
}

/**
 * Express middleware for request correlation
 */
export const correlationMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  // Set correlation ID header in response
  if (req.requestId) {
    res.setHeader('X-Request-ID', req.requestId);
  }

  // Set request ID from header if provided
  const correlationId = req.get('X-Correlation-ID') || req.get('X-Request-ID');
  if (correlationId && !req.requestId) {
    req.requestId = correlationId;
  }

  next();
};

/**
 * Middleware to log database queries
 */
export const databaseQueryLogger = (queryText: string, params?: any[], duration?: number) => {
  const context: LogContext = {
    queryLength: queryText.length,
    paramCount: params?.length || 0,
    duration
  };

  if (duration && duration > 500) {
    logger.warn(LogCategory.DATABASE, `Slow query detected: ${duration}ms`, context, {
      query: queryText.substring(0, 200) + (queryText.length > 200 ? '...' : ''),
      params: params?.slice(0, 5) // Only log first 5 params
    });
  } else {
    logger.debug(LogCategory.DATABASE, 'Database query executed', context, {
      query: queryText.substring(0, 100) + (queryText.length > 100 ? '...' : '')
    });
  }

  // Record performance metric
  if (duration) {
    performanceMonitor.recordMetric('database_query_time', duration, 'ms', {
      queryType: queryText.trim().split(' ')[0].toUpperCase()
    });
  }
};

// Export default request logger middleware
export const requestLogger = RequestLogger.create();