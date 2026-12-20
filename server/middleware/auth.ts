/**
 * @file server/middleware/auth.ts
 * @description Thin re-export barrel for the 12-Way decomposed `server/auth/` module.
 * Preserves 100% backward compatibility for all route and service imports.
 */

import { authMiddleware } from '../auth/middleware/auth.middleware.js';

export type { AuthUser, AuthRequest, JwtPayload, ServicePrincipal } from '../auth/contracts/auth.types.js';
export { verifyJwt } from '../auth/services/jwtVerifier.service.js';
export { requireRole } from './rbac.js';

export const authenticateToken = authMiddleware;
export const verifyToken = authMiddleware;
export const requireAuth = authMiddleware;

export default authMiddleware;
