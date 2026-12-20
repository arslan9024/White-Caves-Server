/**
 * @file server/auth/middleware/auth.middleware.ts
 * @description Express authentication guard: OPTIONS -> public whitelist -> service key -> Bearer JWT.
 * @governance AEG-042 (< 350 lines), AEG-044 (Fail-closed RBAC)
 */

import type { Response, NextFunction } from 'express';
import type {} from '../../types/express.js';
import { AppError } from '../../middleware/errorHandler.js';
import { createLogger } from '../../utils/logger.js';
import {
  HEADER_AEGIS_SERVICE_KEY,
  HEADER_INTERNAL_TOKEN,
  LION_FOUNDER_PROFILE,
  SERVICE_WORKER_PRINCIPAL,
} from '../constants/authPolicy.constants.js';
import type { AuthRequest, AuthUser } from '../contracts/auth.types.js';
import {
  enrichFounderPayload,
  extractBearerToken,
  isDevFounderToken,
} from '../codecs/bearerTokenParser.fp.js';
import { isPublicAuthRoute, timingSafeKeyMatch } from '../codecs/serviceKeyCodec.fp.js';
import { decodeJwt, mapJwtErrorToAppError } from '../services/jwtVerifier.service.js';

const log = createLogger('AuthMiddleware');

export const authMiddleware = (req: AuthRequest, _res: Response, next: NextFunction) => {
  try {
    const fullPath = `${req.baseUrl || ''}${req.path || ''}` || req.originalUrl || '';
    if (isPublicAuthRoute(req.method, fullPath)) {
      return next();
    }

    const serviceKey = req.header(HEADER_AEGIS_SERVICE_KEY);
    const internalToken = req.header(HEADER_INTERNAL_TOKEN);
    if (
      timingSafeKeyMatch(serviceKey, process.env.AEGIS_SERVICE_KEY) ||
      timingSafeKeyMatch(internalToken, process.env.WHITE_CAVES_INTERNAL_TOKEN)
    ) {
      req.user = { ...SERVICE_WORKER_PRINCIPAL };
      return next();
    }

    const token = extractBearerToken(req.headers.authorization);
    if (
      !token &&
      process.env.NODE_ENV !== 'production' &&
      process.env.DEV_AUTH_BYPASS === 'true' &&
      req.user
    ) {
      return next();
    }
    if (!token) {
      log.warn('No Bearer token provided');
      return next(new AppError('No token provided', 401));
    }

    if (isDevFounderToken(token)) {
      req.user = { ...LION_FOUNDER_PROFILE };
      return next();
    }

    const decoded = decodeJwt(token);
    const userId = decoded.id || decoded.sub;
    if (!userId) {
      log.warn('JWT payload missing user ID');
      return next(new AppError('Invalid token', 401));
    }

    const authUser: AuthUser = {
      ...decoded,
      id: String(userId),
    };
    req.user = enrichFounderPayload(authUser);
    return next();
  } catch (error: unknown) {
    return next(mapJwtErrorToAppError(error));
  }
};

export default authMiddleware;
