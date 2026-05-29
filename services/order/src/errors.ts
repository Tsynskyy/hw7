export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'TOKEN_EXPIRED'
  | 'TOKEN_INVALID'
  | 'ACCESS_DENIED'
  | 'ORDER_NOT_FOUND'
  | 'ORDER_LIMIT_EXCEEDED'
  | 'ORDER_HAS_ACTIVE'
  | 'ORDER_OWNERSHIP_VIOLATION'
  | 'INVALID_STATE_TRANSITION'
  // forwarded from catalog:
  | 'PRODUCT_NOT_FOUND'
  | 'PRODUCT_INACTIVE'
  | 'INSUFFICIENT_STOCK'
  | 'PROMO_CODE_INVALID'
  | 'PROMO_CODE_MIN_AMOUNT'
  | 'INTERNAL_ERROR';

const HTTP_STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  TOKEN_EXPIRED: 401,
  TOKEN_INVALID: 401,
  ACCESS_DENIED: 403,
  ORDER_NOT_FOUND: 404,
  ORDER_LIMIT_EXCEEDED: 429,
  ORDER_HAS_ACTIVE: 409,
  ORDER_OWNERSHIP_VIOLATION: 403,
  INVALID_STATE_TRANSITION: 409,
  PRODUCT_NOT_FOUND: 404,
  PRODUCT_INACTIVE: 409,
  INSUFFICIENT_STOCK: 409,
  PROMO_CODE_INVALID: 422,
  PROMO_CODE_MIN_AMOUNT: 422,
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
