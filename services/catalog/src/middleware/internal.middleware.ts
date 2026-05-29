import { NextFunction, Request, Response } from 'express';
import { config } from '../config';

export function internalAuth(req: Request, res: Response, next: NextFunction): void {
  if (req.headers['x-internal-token'] !== config.internalToken) {
    res.locals.errorCode = 'ACCESS_DENIED';
    res.status(403).json({ error_code: 'ACCESS_DENIED', message: 'Invalid internal token', details: null });
    return;
  }
  next();
}
