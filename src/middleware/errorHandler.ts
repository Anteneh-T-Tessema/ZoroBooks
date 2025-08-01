import { Request, Response, NextFunction } from 'express';
import { ValidationError } from '@mikro-orm/core';

export interface ApiError extends Error {
  statusCode?: number;
  code?: string;
}

export class BadRequestError extends Error implements ApiError {
  statusCode = 400;
  code = 'BAD_REQUEST';

  constructor(message: string) {
    super(message);
    this.name = 'BadRequestError';
  }
}

export class NotFoundError extends Error implements ApiError {
  statusCode = 404;
  code = 'NOT_FOUND';

  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends Error implements ApiError {
  statusCode = 409;
  code = 'CONFLICT';

  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

export class InternalServerError extends Error implements ApiError {
  statusCode = 500;
  code = 'INTERNAL_SERVER_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'InternalServerError';
  }
}

export function errorHandler(
  error: ApiError,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  console.error('Error:', error);

  // Handle MikroORM validation errors
  if (error instanceof ValidationError) {
    res.status(400).json({
      success: false,
      message: 'Validation failed',
      error: error.message,
      code: 'VALIDATION_ERROR'
    });
    return;
  }

  // Handle custom API errors
  if (error.statusCode) {
    res.status(error.statusCode).json({
      success: false,
      message: error.message,
      code: error.code || 'ERROR'
    });
    return;
  }

  // Handle database constraint errors
  if (error.message.includes('duplicate key value')) {
    res.status(409).json({
      success: false,
      message: 'Resource already exists',
      code: 'DUPLICATE_RESOURCE'
    });
    return;
  }

  if (error.message.includes('foreign key constraint')) {
    res.status(400).json({
      success: false,
      message: 'Invalid reference to related resource',
      code: 'FOREIGN_KEY_CONSTRAINT'
    });
    return;
  }

  // Default error response
  res.status(500).json({
    success: false,
    message: 'Internal server error',
    code: 'INTERNAL_SERVER_ERROR'
  });
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}