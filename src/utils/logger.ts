import winston from 'winston';
import path from 'path';

export enum LogLevel {
  ERROR = 'error',
  WARN = 'warn',
  INFO = 'info',
  HTTP = 'http',
  VERBOSE = 'verbose',
  DEBUG = 'debug',
  SILLY = 'silly'
}

export enum LogCategory {
  SYSTEM = 'SYSTEM',
  AUTH = 'AUTH',
  BANK_SYNC = 'BANK_SYNC',
  AI_CATEGORIZATION = 'AI_CATEGORIZATION',
  JOURNAL = 'JOURNAL',
  ACCOUNTING = 'ACCOUNTING',
  API = 'API',
  DATABASE = 'DATABASE',
  SECURITY = 'SECURITY',
  PERFORMANCE = 'PERFORMANCE',
  AUDIT = 'AUDIT',
  ERROR = 'ERROR',
  PAYMENT = 'PAYMENT'
}

export interface LogContext {
  userId?: string;
  organizationId?: string;
  requestId?: string;
  sessionId?: string;
  ipAddress?: string;
  userAgent?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  duration?: number;
  transactionId?: string;
  connectionId?: string;
  accountId?: string;
  amount?: number;
  [key: string]: any;
}

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  category: LogCategory;
  message: string;
  context?: LogContext;
  error?: {
    name: string;
    message: string;
    stack?: string;
    code?: string;
  };
  metadata?: any;
}

/**
 * Comprehensive logging service with structured logging
 */
export class Logger {
  private static instance: Logger;
  private winston: winston.Logger;
  private logDirectory: string;

  private constructor() {
    this.logDirectory = process.env.LOG_DIRECTORY || './logs';
    this.winston = this.createWinstonLogger();
  }

  static getInstance(): Logger {
    if (!Logger.instance) {
      Logger.instance = new Logger();
    }
    return Logger.instance;
  }

  private createWinstonLogger(): winston.Logger {
    const logFormat = winston.format.combine(
      winston.format.timestamp(),
      winston.format.errors({ stack: true }),
      winston.format.json(),
      winston.format.printf((info: any) => {
        const logEntry: StructuredLogEntry = {
          timestamp: info.timestamp as string,
          level: info.level as LogLevel,
          category: info.category || LogCategory.SYSTEM,
          message: info.message as string,
          context: info.context as LogContext,
          error: info.error,
          metadata: info.metadata
        };
        return JSON.stringify(logEntry);
      })
    );

    const transports: winston.transport[] = [
      // Console transport for development
      new winston.transports.Console({
        level: process.env.LOG_LEVEL || 'info',
        format: winston.format.combine(
          winston.format.colorize(),
          winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
          winston.format.printf((info: any) => {
            const category = info.category ? `[${info.category}]` : '';
            const context = info.context ? ` ${JSON.stringify(info.context)}` : '';
            return `${info.timestamp} ${info.level}${category}: ${info.message}${context}`;
          })
        )
      })
    ];

    // File transports for production
    if (process.env.NODE_ENV === 'production' || process.env.ENABLE_FILE_LOGGING === 'true') {
      // General application log
      transports.push(
        new winston.transports.File({
          filename: path.join(this.logDirectory, 'application.log'),
          level: 'info',
          format: logFormat,
          maxsize: 50 * 1024 * 1024, // 50MB
          maxFiles: 10
        })
      );

      // Error log
      transports.push(
        new winston.transports.File({
          filename: path.join(this.logDirectory, 'error.log'),
          level: 'error',
          format: logFormat,
          maxsize: 50 * 1024 * 1024, // 50MB
          maxFiles: 5
        })
      );

      // Audit log
      transports.push(
        new winston.transports.File({
          filename: path.join(this.logDirectory, 'audit.log'),
          level: 'info',
          format: logFormat,
          maxsize: 100 * 1024 * 1024, // 100MB
          maxFiles: 20
        })
      );

      // Security log
      transports.push(
        new winston.transports.File({
          filename: path.join(this.logDirectory, 'security.log'),
          level: 'warn',
          format: logFormat,
          maxsize: 50 * 1024 * 1024, // 50MB
          maxFiles: 10
        })
      );

      // Performance log
      transports.push(
        new winston.transports.File({
          filename: path.join(this.logDirectory, 'performance.log'),
          level: 'info',
          format: logFormat,
          maxsize: 50 * 1024 * 1024, // 50MB
          maxFiles: 5
        })
      );
    }

    return winston.createLogger({
      level: process.env.LOG_LEVEL || 'info',
      transports,
      exitOnError: false,
      // Handle uncaught exceptions and rejections
      exceptionHandlers: [
        new winston.transports.File({
          filename: path.join(this.logDirectory, 'exceptions.log'),
          format: logFormat
        })
      ],
      rejectionHandlers: [
        new winston.transports.File({
          filename: path.join(this.logDirectory, 'rejections.log'),
          format: logFormat
        })
      ]
    });
  }

  /**
   * Log a message with specified level and category
   */
  log(level: LogLevel, category: LogCategory, message: string, context?: LogContext, error?: Error, metadata?: any): void {
    const logData: any = {
      level,
      category,
      message,
      context,
      metadata
    };

    if (error) {
      logData.error = {
        name: error.name,
        message: error.message,
        stack: error.stack,
        code: (error as any).code
      };
    }

    this.winston.log(logData);
  }

  /**
   * Log error messages
   */
  error(category: LogCategory, message: string, context?: LogContext, error?: Error, metadata?: any): void {
    this.log(LogLevel.ERROR, category, message, context, error, metadata);
  }

  /**
   * Log warning messages
   */
  warn(category: LogCategory, message: string, context?: LogContext, metadata?: any): void {
    this.log(LogLevel.WARN, category, message, context, undefined, metadata);
  }

  /**
   * Log info messages
   */
  info(category: LogCategory, message: string, context?: LogContext, metadata?: any): void {
    this.log(LogLevel.INFO, category, message, context, undefined, metadata);
  }

  /**
   * Log debug messages
   */
  debug(category: LogCategory, message: string, context?: LogContext, metadata?: any): void {
    this.log(LogLevel.DEBUG, category, message, context, undefined, metadata);
  }

  /**
   * Log HTTP requests
   */
  http(message: string, context?: LogContext, metadata?: any): void {
    this.log(LogLevel.HTTP, LogCategory.API, message, context, undefined, metadata);
  }

  /**
   * Log authentication events
   */
  auth(level: LogLevel, message: string, context?: LogContext, metadata?: any): void {
    this.log(level, LogCategory.AUTH, message, context, undefined, metadata);
  }

  /**
   * Log bank synchronization events
   */
  bankSync(level: LogLevel, message: string, context?: LogContext, error?: Error, metadata?: any): void {
    this.log(level, LogCategory.BANK_SYNC, message, context, error, metadata);
  }

  /**
   * Log AI categorization events
   */
  aiCategorization(level: LogLevel, message: string, context?: LogContext, error?: Error, metadata?: any): void {
    this.log(level, LogCategory.AI_CATEGORIZATION, message, context, error, metadata);
  }

  /**
   * Log journal/accounting events
   */
  journal(level: LogLevel, message: string, context?: LogContext, error?: Error, metadata?: any): void {
    this.log(level, LogCategory.JOURNAL, message, context, error, metadata);
  }

  /**
   * Log database events
   */
  database(level: LogLevel, message: string, context?: LogContext, error?: Error, metadata?: any): void {
    this.log(level, LogCategory.DATABASE, message, context, error, metadata);
  }

  /**
   * Log security events
   */
  security(level: LogLevel, message: string, context?: LogContext, error?: Error, metadata?: any): void {
    this.log(level, LogCategory.SECURITY, message, context, error, metadata);
  }

  /**
   * Log performance metrics
   */
  performance(message: string, context?: LogContext, metadata?: any): void {
    this.log(LogLevel.INFO, LogCategory.PERFORMANCE, message, context, undefined, metadata);
  }

  /**
   * Log audit events
   */
  audit(message: string, context?: LogContext, metadata?: any): void {
    this.log(LogLevel.INFO, LogCategory.AUDIT, message, context, undefined, metadata);
  }

  /**
   * Create a child logger with default context
   */
  child(defaultContext: LogContext): ChildLogger {
    return new ChildLogger(this, defaultContext);
  }

  /**
   * Get log statistics
   */
  getStats(): any {
    // This would be implemented with log aggregation in production
    return {
      logDirectory: this.logDirectory,
      level: this.winston.level,
      transports: this.winston.transports.length
    };
  }

  /**
   * Flush all log transports
   */
  async flush(): Promise<void> {
    return new Promise((resolve) => {
      this.winston.on('finish', resolve);
      this.winston.end();
    });
  }
}

/**
 * Child logger with default context
 */
export class ChildLogger {
  constructor(
    private parent: Logger,
    private defaultContext: LogContext
  ) {}

  private mergeContext(context?: LogContext): LogContext {
    return { ...this.defaultContext, ...context };
  }

  error(category: LogCategory, message: string, context?: LogContext, error?: Error, metadata?: any): void {
    this.parent.error(category, message, this.mergeContext(context), error, metadata);
  }

  warn(category: LogCategory, message: string, context?: LogContext, metadata?: any): void {
    this.parent.warn(category, message, this.mergeContext(context), metadata);
  }

  info(category: LogCategory, message: string, context?: LogContext, metadata?: any): void {
    this.parent.info(category, message, this.mergeContext(context), metadata);
  }

  debug(category: LogCategory, message: string, context?: LogContext, metadata?: any): void {
    this.parent.debug(category, message, this.mergeContext(context), metadata);
  }

  http(message: string, context?: LogContext, metadata?: any): void {
    this.parent.http(message, this.mergeContext(context), metadata);
  }

  auth(level: LogLevel, message: string, context?: LogContext, metadata?: any): void {
    this.parent.auth(level, message, this.mergeContext(context), metadata);
  }

  bankSync(level: LogLevel, message: string, context?: LogContext, error?: Error, metadata?: any): void {
    this.parent.bankSync(level, message, this.mergeContext(context), error, metadata);
  }

  aiCategorization(level: LogLevel, message: string, context?: LogContext, error?: Error, metadata?: any): void {
    this.parent.aiCategorization(level, message, this.mergeContext(context), error, metadata);
  }

  journal(level: LogLevel, message: string, context?: LogContext, error?: Error, metadata?: any): void {
    this.parent.journal(level, message, this.mergeContext(context), error, metadata);
  }

  database(level: LogLevel, message: string, context?: LogContext, error?: Error, metadata?: any): void {
    this.parent.database(level, message, this.mergeContext(context), error, metadata);
  }

  security(level: LogLevel, message: string, context?: LogContext, error?: Error, metadata?: any): void {
    this.parent.security(level, message, this.mergeContext(context), error, metadata);
  }

  performance(message: string, context?: LogContext, metadata?: any): void {
    this.parent.performance(message, this.mergeContext(context), metadata);
  }

  audit(message: string, context?: LogContext, metadata?: any): void {
    this.parent.audit(message, this.mergeContext(context), metadata);
  }
}

// Export singleton instance
export const logger = Logger.getInstance();