export type ErrorCode = 'VALIDATION_ERROR' | 'TOKEN_INVALID' | 'REFRESH_TOKEN_INVALID' | 'INTERNAL_ERROR';

const HTTP_STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  TOKEN_INVALID: 401,
  REFRESH_TOKEN_INVALID: 401,
  INTERNAL_ERROR: 500,
};

export class AppError extends Error {
  readonly statusCode: number;
  readonly errorCode: ErrorCode;
  readonly details?: unknown;

  constructor(errorCode: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.errorCode = errorCode;
    this.statusCode = HTTP_STATUS[errorCode];
    this.details = details;
  }
}
