/**
 * @file server/auth/services/jwtVerifier.service.ts
 * @description JWT verification and structured error mapping service.
 * @governance AEG-042 (< 350 lines), AEG-046 (OOP/Service layer)
 */

import jwt from 'jsonwebtoken';
import { AppError } from '../../middleware/errorHandler.js';
import { JWT_SECRET } from '../../config/env.js';
import { createLogger } from '../../utils/logger.js';
import { JWT_ALGORITHM } from '../constants/authPolicy.constants.js';
import type { JwtPayload } from '../contracts/auth.types.js';

const log = createLogger('JwtVerifierService');

export function decodeJwt(token: string): JwtPayload {
  return jwt.verify(token, JWT_SECRET, { algorithms: [JWT_ALGORITHM] }) as JwtPayload;
}

export function mapJwtErrorToAppError(error: unknown): AppError {
  if (error instanceof jwt.TokenExpiredError) {
    log.warn(`JWT expired at ${error.expiredAt?.toISOString?.()}`);
    return new AppError('Token expired', 401);
  }
  if (error instanceof jwt.NotBeforeError) {
    log.warn(`JWT not active until ${error.date?.toISOString?.()}`);
    return new AppError('Token not yet active', 401);
  }
  if (error instanceof jwt.JsonWebTokenError) {
    log.warn(`JWT malformed: ${error.message}`);
    return new AppError('Invalid token', 401);
  }
  log.error('Unexpected auth error', {
    error: error instanceof Error ? error.message : String(error),
  });
  return new AppError('Authentication failed', 401);
}

/**
 * Verify a JWT token string and return the decoded payload, or null on failure.
 * Used by non-Express code (e.g. Socket.io middleware) that cannot call next().
 */
export function verifyJwt(token: string): { id: string; email: string; role: string } | null {
  try {
    const decoded = decodeJwt(token);
    const userId = decoded.id || decoded.sub;
    if (!userId || !decoded.email || !decoded.role) return null;
    return {
      id: String(userId),
      email: decoded.email,
      role: decoded.role,
    };
  } catch {
    return null;
  }
}
