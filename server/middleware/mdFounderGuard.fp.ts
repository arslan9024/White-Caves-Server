// server/middleware/mdFounderGuard.fp.ts (< 350 lines | AEG-042, AEG-051)
import { FOUNDER_EMAIL } from '../auth/constants/authPolicy.constants.js';

export interface MdFounderPrincipal {
  readonly role?: string | null;
  readonly email?: string | null;
}

export interface MdFounderDecision {
  readonly allowed: boolean;
  readonly statusCode: 200 | 403;
  readonly reason?: string;
}

/**
 * 1.1 Resolves the canonical Founder Gmail from `MD_FOUNDER_EMAIL` env or SSOT constant.
 */
export function getMdFounderEmail(): string {
  const envEmail = process.env.MD_FOUNDER_EMAIL?.trim().toLowerCase();
  return envEmail && envEmail.length > 0 ? envEmail : FOUNDER_EMAIL.toLowerCase();
}

/**
 * 1.2 Fail-closed Tier-3 CONFIDENTIAL_MD_ONLY check:
 * Requires `role === 'MANAGING_DIRECTOR'` AND exact Founder Gmail match.
 */
export function isMdFounderUser(user?: MdFounderPrincipal | null): MdFounderDecision {
  if (!user) {
    return {
      allowed: false,
      statusCode: 403,
      reason: 'Forbidden: Managing Director founder clearance required',
    };
  }

  const normalizedRole = String(user.role || '').trim().toUpperCase();
  if (normalizedRole !== 'MANAGING_DIRECTOR') {
    return {
      allowed: false,
      statusCode: 403,
      reason: 'Forbidden: role MANAGING_DIRECTOR required',
    };
  }

  const normalizedEmail = String(user.email || '').trim().toLowerCase();
  if (!normalizedEmail || normalizedEmail !== getMdFounderEmail()) {
    return {
      allowed: false,
      statusCode: 403,
      reason: 'Forbidden: verified Founder Gmail required',
    };
  }

  return { allowed: true, statusCode: 200 };
}
