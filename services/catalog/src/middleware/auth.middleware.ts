import { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors';
import { verifyAccessToken, type JwtPayload } from '../jwt';

export function authMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next();

  try {
    const payload: JwtPayload = verifyAccessToken(header.slice(7));
    req.userId = payload.sub;
    req.userRole = payload.role;
  } catch (err) {
    if (err instanceof AppError) req.tokenError = err.errorCode as 'TOKEN_EXPIRED' | 'TOKEN_INVALID';
  }

  next();
}

function unauthorized(req: Request, res: Response): void {
  const code = req.tokenError ?? 'TOKEN_INVALID';
  res.locals.errorCode = code;
  res.status(401).json({ error_code: code, message: 'Authentication required', details: null });
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.userId) return unauthorized(req, res);
  next();
}

export function requireRole(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.userId) return unauthorized(req, res);
    if (!roles.includes(req.userRole ?? '')) {
      res.locals.errorCode = 'ACCESS_DENIED';
      res.status(403).json({ error_code: 'ACCESS_DENIED', message: `Requires role: ${roles.join(' or ')}`, details: null });
      return;
    }
    next();
  };
}
