import jwt from 'jsonwebtoken';
import { config } from './config';
import { AppError } from './errors';

export interface JwtPayload {
  sub: string;
  role: string;
}

export function verifyAccessToken(token: string): JwtPayload {
  try {
    return jwt.verify(token, config.jwt.accessSecret) as JwtPayload;
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) throw new AppError('TOKEN_EXPIRED', 'Access token expired');
    throw new AppError('TOKEN_INVALID', 'Invalid access token');
  }
}
