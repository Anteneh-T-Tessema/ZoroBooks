import express from 'express';
import { MikroORM } from '@mikro-orm/core';
import { createRoutes } from './routes';
import { AuthMiddleware } from './middleware/auth';
import { 
  securityHeaders, 
  sanitizeRequest, 
  securityRequestLogger,
  apiRateLimiter 
} from './middleware/security';
import { EncryptionUtils } from './utils/encryption';
import { errorHandler } from './middleware/errorHandler';
import { requestLogger, correlationMiddleware } from './middleware/requestLogger';
import { logger, LogCategory, LogLevel } from './utils/logger';
import { performanceMonitor } from './utils/performanceMonitor';
import { healthCheckService } from './utils/healthCheck';
import { setupSwagger } from './config/swagger';
import { ApiDocumentationService } from './services/ApiDocumentationService';
import { 
  createValidationMiddleware, 
  validationErrorHandler,
  apiVersioning,
  contentNegotiation 
} from './middleware/validation';

export async function createApp(orm: MikroORM): Promise<express.Application> {
  const app = express();

  // Validate encryption setup
  if (!EncryptionUtils.validateEncryptionSetup()) {
    logger.warn(LogCategory.SECURITY, 'Encryption is not properly configured', {
      recommendation: 'Set ENCRYPTION_KEY environment variable'
    });
  }

  // Request correlation and logging middleware (before other middleware)
  app.use(correlationMiddleware);
  app.use(requestLogger);

  // Security middleware
  app.use(securityHeaders);
  app.use(apiRateLimiter);
  app.use(sanitizeRequest);

  // Basic middleware
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  // CORS middleware (configure as needed for your environment)
  app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    
    if (req.method === 'OPTIONS') {
      res.sendStatus(200);
    } else {
      next();
    }
  });

  // API versioning and content negotiation
  app.use('/api', apiVersioning);
  app.use('/api', contentNegotiation);

  // Setup API documentation
  const apiDocService = new ApiDocumentationService();
  apiDocService.setupDocumentationRoutes(app);
  setupSwagger(app);

  // OpenAPI validation middleware
  app.use('/api', createValidationMiddleware());
  app.use('/api', validationErrorHandler);

  // Health check endpoints
  app.get('/health', healthCheckService.getHealthCheckMiddleware());
  app.get('/api/health', healthCheckService.getHealthCheckMiddleware());
  
  // Metrics endpoint
  app.get('/api/metrics', (req, res) => {
    const metrics = performanceMonitor.exportMetrics();
    res.json({
      timestamp: new Date().toISOString(),
      ...metrics
    });
  });

  // Mount API routes with versioning
  app.use('/api/v1', createRoutes(orm.em));
  
  // Redirect /api to /api/v1 for backward compatibility
  app.use('/api', (req, res, next) => {
    if (!req.path.startsWith('/v1') && !req.path.startsWith('/docs') && !req.path.startsWith('/openapi') && req.path !== '/health' && req.path !== '/metrics') {
      return res.redirect(301, `/api/v1${req.path}`);
    }
    next();
  });

  // Global error handling middleware
  app.use(errorHandler);

  // 404 handler
  app.use('*', (req, res) => {
    res.status(404).json({
      error: 'Not found',
      message: `Route ${req.method} ${req.originalUrl} not found`
    });
  });

  return app;
}

// Example usage
export async function startServer(port: number = 3000): Promise<void> {
  // Set up global error handlers
  process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
    process.exit(1);
  });
  process.on('uncaughtException', (error) => {
    console.error('Uncaught Exception:', error);
    process.exit(1);
  });

  // Start health checks
  healthCheckService.startPeriodicChecks(60000); // Every minute

  // Log application startup
  logger.info(LogCategory.SYSTEM, 'Starting Aria Finance Core Accounting Engine', {
    nodeVersion: process.version,
    platform: process.platform,
    environment: process.env.NODE_ENV || 'development',
    port
  });

  try {
    // Initialize MikroORM (you would configure this based on your database setup)
    const orm = await MikroORM.init({
      // Your MikroORM configuration here
      entities: ['./src/models'],
      dbName: process.env.DB_NAME || 'aria_finance',
      driver: require('@mikro-orm/postgresql').PostgreSqlDriver,
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432'),
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || 'password',
      debug: process.env.NODE_ENV === 'development'
    });

    const app = await createApp(orm);

    // Import security config after app creation to avoid circular dependencies
    const { SecurityConfigManager } = await import('./config/security');
    
    // Log security status
    SecurityConfigManager.logSecurityStatus();
    
    // Check for HTTPS configuration
    const httpsOptions = SecurityConfigManager.createHTTPSOptions();
    
    if (httpsOptions) {
      const https = await import('https');
      const secureServer = https.createServer(httpsOptions, app);
      const securePort = SecurityConfigManager.getConfig().ssl.port;
      
      secureServer.listen(securePort, () => {
        logger.info(LogCategory.SYSTEM, 'HTTPS server started successfully', {
          port: securePort,
          mode: 'HTTPS',
          urls: {
            api: `https://localhost:${securePort}/api`,
            health: `https://localhost:${securePort}/api/health`,
            metrics: `https://localhost:${securePort}/api/metrics`,
            docs: `https://localhost:${securePort}/api/docs`
          }
        });
        
        console.log(`🔒 Aria Finance Core Accounting Engine HTTPS server running on port ${securePort}`);
        console.log(`📚 API Documentation: https://localhost:${securePort}/api/docs`);
        console.log(`❤️  Health Check: https://localhost:${securePort}/api/health`);
        console.log(`📊 Metrics: https://localhost:${securePort}/api/metrics`);
      });
      
      // Also start HTTP server for redirects
      app.listen(port, () => {
        logger.info(LogCategory.SYSTEM, 'HTTP redirect server started', { port });
        console.log(`🚀 HTTP server running on port ${port} (redirects to HTTPS)`);
      });
    } else {
      app.listen(port, () => {
        logger.info(LogCategory.SYSTEM, 'HTTP server started successfully', {
          port,
          mode: 'HTTP',
          urls: {
            api: `http://localhost:${port}/api`,
            health: `http://localhost:${port}/api/health`,
            metrics: `http://localhost:${port}/api/metrics`,
            docs: `http://localhost:${port}/api/docs`
          }
        });
        
        console.log(`🚀 Aria Finance Core Accounting Engine API server running on port ${port}`);
        console.log(`📚 API Documentation: http://localhost:${port}/api/docs`);
        console.log(`❤️  Health Check: http://localhost:${port}/api/health`);
        console.log(`📊 Metrics: http://localhost:${port}/api/metrics`);
        console.log(`⚠️  Running in HTTP mode. Enable SSL for production.`);
      });
    }
  } catch (error) {
    logger.error(LogCategory.SYSTEM, 'Failed to start server', undefined, error as Error);
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}