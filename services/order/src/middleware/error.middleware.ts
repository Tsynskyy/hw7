import { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors';

interface ValidationError {
  errors: Array<{ path?: string; message?: string }>;
}

function isValidationError(err: unknown): err is ValidationError {
  return typeof err === 'object' && err !== null && 'errors' in err && Array.isArray((err as { errors: unknown }).errors);
}

export function errorMiddleware(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.locals.errorCode = err.errorCode;
    res.status(err.statusCode).json({
      error_code: err.errorCode,
      message: err.message,
      details: err.details ?? null,
    });
    return;
  }

  if (isValidationError(err)) {
    res.locals.errorCode = 'VALIDATION_ERROR';
    res.status(400).json({
      error_code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: {
        errors: err.errors.map((e) => ({ path: e.path, message: e.message })),
      },
    });
    return;
  }

  console.error('Unknown error:', err);
  res.locals.errorCode = 'INTERNAL_ERROR';
  res.status(500).json({ error_code: 'INTERNAL_ERROR', message: 'Internal server error', details: null });
}
