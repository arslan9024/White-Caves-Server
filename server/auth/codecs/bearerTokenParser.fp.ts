/**
 * @file server/auth/codecs/bearerTokenParser.fp.ts
 * @description Pure FP helpers for Bearer token extraction and founder enrichment.
 * @governance AEG-042 (< 350 lines), AEG-046 (Pure FP — zero I/O or side effects)
 */

import { FOUNDER_EMAIL } from '../constants/authPolicy.constants.js';
import type { AuthUser } from '../contracts/auth.types.js';

export function extractBearerToken(authorizationHeader?: string): string | null {
  if (!authorizationHeader) return null;
  if (!authorizationHeader.startsWith('Bearer ')) return null;
  const token = authorizationHeader.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

export function isDevFounderToken(token: string): boolean {
  return token.startsWith('dev-founder-') || token === 'founder-offline-token';
}

export function enrichFounderPayload(user: AuthUser): AuthUser {
  if (user.email?.toLowerCase() === FOUNDER_EMAIL) {
    return {
      ...user,
      role: 'managing_director',
      accessLevel: 5,
      tier: 'LEVEL_5_MASTER',
    };
  }
  return user;
}
