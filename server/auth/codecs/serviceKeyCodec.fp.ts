/**
 * @file server/auth/codecs/serviceKeyCodec.fp.ts
 * @description Pure FP constant-time service key verification and public route matching.
 * @governance AEG-042 (< 350 lines), AEG-044 (Fail-closed), AEG-046 (Pure FP)
 */

import crypto from 'node:crypto';
import {
  PUBLIC_EXACT_ROUTES,
  PUBLIC_ROUTE_PREFIXES,
} from '../constants/authPolicy.constants.js';

export function timingSafeKeyMatch(
  provided: string | undefined,
  expected: string | undefined,
): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isPublicAuthRoute(method: string, path: string): boolean {
  const upperMethod = method.toUpperCase();
  if (upperMethod === 'OPTIONS') return true;

  const cleanPath = path.split('?')[0] ?? path;
  if (PUBLIC_EXACT_ROUTES.includes(cleanPath)) return true;

  if (upperMethod === 'GET' && cleanPath === '/api/assistants') return true;

  return PUBLIC_ROUTE_PREFIXES.some(
    (prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`),
  );
}
