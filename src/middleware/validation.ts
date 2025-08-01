import { Request, Response, NextFunction } from 'express';
import * as OpenApiValidator from 'express-openapi-validator';
import { OpenAPIV3 } from 'openapi-types';
import { specs } from '../docs/swagger';
import { logger, LogCategory } from '../utils/logger';
import { CustomError } from '../errors/CustomErrors';

/**
 * OpenAPI validation middleware configuration
 */
export const createValidationMiddleware = () => {
  return OpenApiValidator.middleware({
    apiSpec: specs as OpenAPIV3.Document,
    validateRequests: {
      allowUnknownQueryParameters: false,
      removeAdditional: 'failing',
      coerceTypes: true
    },
    validateResponses: {
      removeAdditional: 'failing',
      onError: (error: any, body: any, req: Request) => {
        logger.error(LogCategory.VALIDATION, 'Response validation failed', {
          path: req.path,
          method: req.method,
          error: error.message,
          responseBody: body
        });
      }
    },
    validateSecurity: {
      handlers: {
        bearerAuth: (req: Request, scopes: string[], schema: OpenAPIV3.SecuritySchemeObject) => {
          // JWT validation is handled by our auth middleware
          return true;
        }
      }
    },
    ignorePaths: (path: string) => {
      // Skip validation for certain paths
      const skipPaths = [
        '/api/docs',
        '/api/health',
        '/api/metrics'
      ];
      return skipPaths.some(skipPath => path.startsWith(skipPath));
    }
  });
};

/**
 * Custom validation error handler
 */
export const validationErrorHandler = (
  error: any,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  if (error.status === 400 && error.errors) {
    // OpenAPI validation error
    const validationErrors = error.errors.map((err: any) => ({
      field: err.path,
      message: err.message,
      value: err.errorCode
    }));

    logger.warn(LogCategory.VALIDATION, 'Request validation failed', {
      path: req.path,
      method: req.method,
      errors: validationErrors,
      requestId: req.headers['x-request-id']
    });

    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: validationErrors,
        timestamp: new Date().toISOString(),
        requestId: req.headers['x-request-id'],
        path: req.path,
        method: req.method
      }
    });
  }

  next(error);
};

/**
 * Schema validation decorator for manual validation
 */
export const validateSchema = (schema: any) => {
  return (target: any, propertyName: string, descriptor: PropertyDescriptor) => {
    const method = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      const [req, res, next] = args;
      
      try {
        // Validate request body against schema
        if (schema.body) {
          const { error } = schema.body.validate(req.body);
          if (error) {
            throw new CustomError(
              'VALIDATION_ERROR',
              `Request body validation failed: ${error.details[0].message}`,
              400,
              { field: error.details[0].path.join('.') }
            );
          }
        }

        // Validate query parameters
        if (schema.query) {
          const { error } = schema.query.validate(req.query);
          if (error) {
            throw new CustomError(
              'VALIDATION_ERROR',
              `Query parameter validation failed: ${error.details[0].message}`,
              400,
              { field: error.details[0].path.join('.') }
            );
          }
        }

        // Validate path parameters
        if (schema.params) {
          const { error } = schema.params.validate(req.params);
          if (error) {
            throw new CustomError(
              'VALIDATION_ERROR',
              `Path parameter validation failed: ${error.details[0].message}`,
              400,
              { field: error.details[0].path.join('.') }
            );
          }
        }

        return await method.apply(this, args);
      } catch (error) {
        next(error);
      }
    };

    return descriptor;
  };
};

/**
 * Response validation middleware
 */
export const validateResponse = (schema: any) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const originalSend = res.send;

    res.send = function (body: any) {
      if (schema && res.statusCode >= 200 && res.statusCode < 300) {
        const { error } = schema.validate(JSON.parse(body));
        if (error) {
          logger.error(LogCategory.VALIDATION, 'Response validation failed', {
            path: req.path,
            method: req.method,
            statusCode: res.statusCode,
            error: error.details[0].message,
            requestId: req.headers['x-request-id']
          });
        }
      }

      return originalSend.call(this, body);
    };

    next();
  };
};

/**
 * API versioning middleware
 */
export const apiVersioning = (req: Request, res: Response, next: NextFunction) => {
  // Extract version from URL path or header
  const pathVersion = req.path.match(/^\/api\/v(\d+)/)?.[1];
  const headerVersion = req.headers['api-version'] as string;
  const acceptVersion = req.headers.accept?.match(/application\/vnd\.aria\.v(\d+)\+json/)?.[1];

  // Determine API version (priority: path > header > accept header > default)
  const version = pathVersion || headerVersion || acceptVersion || '1';
  
  // Validate version
  const supportedVersions = ['1'];
  if (!supportedVersions.includes(version)) {
    return res.status(400).json({
      error: {
        code: 'UNSUPPORTED_API_VERSION',
        message: `API version ${version} is not supported`,
        supportedVersions,
        timestamp: new Date().toISOString(),
        requestId: req.headers['x-request-id']
      }
    });
  }

  // Set version in request for use by controllers
  req.apiVersion = version;
  
  // Set response headers
  res.setHeader('API-Version', version);
  res.setHeader('Supported-Versions', supportedVersions.join(', '));

  logger.debug(LogCategory.API, 'API version determined', {
    version,
    path: req.path,
    method: req.method,
    requestId: req.headers['x-request-id']
  });

  next();
};

/**
 * Content negotiation middleware
 */
export const contentNegotiation = (req: Request, res: Response, next: NextFunction) => {
  // Set default content type
  if (!res.getHeader('Content-Type')) {
    res.setHeader('Content-Type', 'application/json');
  }

  // Handle different accept headers
  const acceptHeader = req.headers.accept;
  
  if (acceptHeader) {
    if (acceptHeader.includes('application/xml')) {
      // XML support could be added here
      return res.status(406).json({
        error: {
          code: 'NOT_ACCEPTABLE',
          message: 'XML format is not supported. Please use application/json.',
          supportedFormats: ['application/json'],
          timestamp: new Date().toISOString(),
          requestId: req.headers['x-request-id']
        }
      });
    }
  }

  next();
};

// Extend Express Request interface
declare global {
  namespace Express {
    interface Request {
      apiVersion?: string;
    }
  }
}

export default {
  createValidationMiddleware,
  validationErrorHandler,
  validateSchema,
  validateResponse,
  apiVersioning,
  contentNegotiation
};