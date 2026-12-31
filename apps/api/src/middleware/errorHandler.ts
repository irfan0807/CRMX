import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

export class AppError extends Error {
  statusCode: number;
  isOperational: boolean;
  /** Extra fields sent back with the error, such as the companies to choose from at sign-in. */
  details?: Record<string, unknown>;

  constructor(message: string, statusCode: number, details?: Record<string, unknown>) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;

    Error.captureStackTrace(this, this.constructor);
  }
}

export class BadRequestError extends AppError {
  constructor(message: string = 'Bad request', details?: Record<string, unknown>) {
    super(message, 400, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message: string = 'Unauthorized') {
    super(message, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string = 'Forbidden') {
    super(message, 403);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string = 'Not found') {
    super(message, 404);
  }
}

export class ConflictError extends AppError {
  constructor(message: string = 'Conflict') {
    super(message, 409);
  }
}

export class ValidationError extends AppError {
  errors: any[];

  constructor(errors: any[]) {
    super('Validation failed', 422);
    this.errors = errors;
  }
}

export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction,
) => {
  // Log error
  logger.error(err);

  // Handle known operational errors
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.message,
      statusCode: err.statusCode,
      ...(err instanceof ValidationError && { errors: err.errors }),
      ...(err.details || {}),
    });
  }

  // Handle MongoDB duplicate key errors (unique index violated)
  if ((err as any).code === 11000) {
    return res.status(409).json({
      error: 'A record with this value already exists',
      statusCode: 409,
    });
  }

  // Handle Mongoose validation errors
  if (err.name === 'ValidationError' && (err as any).errors) {
    return res.status(400).json({
      error: err.message,
      statusCode: 400,
    });
  }

  // Handle invalid ObjectId / malformed id in a request
  if (err.name === 'CastError') {
    return res.status(400).json({
      error: 'Invalid identifier',
      statusCode: 400,
    });
  }

  // Handle JWT errors
  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({
      error: 'Invalid token',
      statusCode: 401,
    });
  }

  if (err.name === 'TokenExpiredError') {
    return res.status(401).json({
      error: 'Token expired',
      statusCode: 401,
    });
  }

  // A request the server could not read: malformed JSON, a body or file that is too big, a wrong file field
  const status = Number((err as any).status ?? (err as any).statusCode);
  if ((err as any).type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'The request body is not valid JSON', statusCode: 400 });
  }
  if (err.name === 'MulterError') {
    const tooBig = (err as any).code === 'LIMIT_FILE_SIZE';
    return res.status(tooBig ? 413 : 400).json({ error: tooBig ? 'The file is too large' : err.message, statusCode: tooBig ? 413 : 400 });
  }
  if ((err as any).expose === true && status >= 400 && status < 500) {
    return res.status(status).json({ error: err.message, statusCode: status });
  }

  // Handle unknown errors
  const statusCode = 500;
  const message = process.env.NODE_ENV === 'production' 
    ? 'Internal server error' 
    : err.message;

  return res.status(statusCode).json({
    error: message,
    statusCode,
    ...(process.env.NODE_ENV !== 'production' && { stack: err.stack }),
  });
};
