/**
 * @file server/auth/constants/authPolicy.constants.ts
 * @description Single-source-of-truth auth headers, public route whitelists, and principals.
 * @governance AEG-042 (< 350 lines), AEG-046 (Zero hardcoded values in logic)
 */

import type { ServicePrincipal } from '../contracts/auth.types.js';

export const HEADER_AEGIS_SERVICE_KEY = 'x-aegis-service-key';
export const HEADER_INTERNAL_TOKEN = 'x-white-caves-internal';
export const JWT_ALGORITHM = 'HS256' as const;

export const FOUNDER_EMAIL = 'arslanmalikgoraha@gmail.com';

export const LION_FOUNDER_PROFILE = {
  id: 'dev-lion-001',
  email: FOUNDER_EMAIL,
  role: 'managing_director',
  name: 'Arslan Goraha',
  accessLevel: 5,
  tier: 'LEVEL_5_MASTER',
} as const;

export const SERVICE_WORKER_PRINCIPAL: ServicePrincipal = {
  id: 'aegis-service-worker',
  email: 'worker@whitecaves.internal',
  role: 'owner',
  name: 'AEGIS Internal Service Worker',
  accessLevel: 4,
  tier: 'INTERNAL_SERVICE',
} as const;

export const PUBLIC_EXACT_ROUTES: readonly string[] = [
  '/',
  '/health',
  '/health/live',
  '/health/ready',
  '/ready',
  '/api/health',
  '/api/health/db',
  '/api/aegis/health',
  '/api/aegis/readiness',
  '/api/system/stats',
  '/sitemap.xml',
] as const;

export const PUBLIC_ROUTE_PREFIXES: readonly string[] = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/refresh',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/auth/webauthn/login',
  '/api/public',
  '/api/homepage',
  '/api/contact',
  '/api/ai/chat',
] as const;
