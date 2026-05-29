import 'express';

declare global {
  namespace Express {
    interface Request {
      userId?: string;
      userRole?: string;
      tokenError?: 'TOKEN_EXPIRED' | 'TOKEN_INVALID';
    }
  }
}
