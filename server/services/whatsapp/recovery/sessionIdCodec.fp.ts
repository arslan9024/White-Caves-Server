/**
 * recovery/sessionIdCodec.fp.ts — Pure FP session identifier resolver for recovery & reconnect.
 * Resolves canonical `phoneDigits` / `session-<phoneDigits>` and master aliases
 * (`'master'` -> `FLEET_MASTER_PHONE_DIGITS`), while rejecting `session-session-*` double-prefixing.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP) | AEG-043-P
 */

import {
  CANONICAL_PHONE_DIGITS_REGEX,
  CANONICAL_PHONE_SESSION_REGEX,
  SOVEREIGN_MASTER_DIGITS,
} from '../fleet/fleetRoles.constants.js';
import { isDoublePrefixedSessionId } from '../fleet/fleetCanonicalIndex.fp.js';
import { FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from '../fleet.constants.js';
import { SessionIdValidationError } from './sessionIdCodec.types.js';

export { SessionIdValidationError };

export type CanonicalSessionId = string & { readonly __brand: 'CanonicalSessionId' };

const DEFAULT_MASTER_DIGITS = SOVEREIGN_MASTER_DIGITS || FLEET_MASTER_PHONE_DIGITS;
const MASTER_ALIASES = new Set(['master', FLEET_MASTER_SESSION_ID, 'primary', 'session-primary']);
const DIGITS_PATTERN = /^[1-9]\d{6,14}$/;

export function maskSessionIdForLog(sessionId: string): string {
  const trimmed = sessionId.trim();
  if (!trimmed) return '<empty>';
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 4) {
    return `session-***${digits.slice(-4)}`;
  }
  if (trimmed.length <= 6) {
    return '***';
  }
  return `${trimmed.slice(0, 3)}***`;
}

function normalizeMasterDigits(fallbackMasterDigits?: string): string {
  const raw = (fallbackMasterDigits ?? process.env.MASTER_WA_PHONE ?? DEFAULT_MASTER_DIGITS).replace(/\D/g, '');
  return DIGITS_PATTERN.test(raw) ? raw : DEFAULT_MASTER_DIGITS;
}

/**
 * Resolves raw user/route/service session identifiers into a branded CanonicalSessionId
 * (`session-<phoneDigits>`), mapping `'master'` / `'session-master'` to `FLEET_MASTER_PHONE_DIGITS`.
 * Rejects empty, truncated, `session-session-*`, or bare `"session-"` inputs with SessionIdValidationError.
 */
export function resolveCanonicalSessionId(
  rawInput: unknown,
  fallbackMasterDigits?: string,
): CanonicalSessionId {
  if (typeof rawInput !== 'string') {
    throw new SessionIdValidationError('Session ID must be a non-empty string', '<non-string>');
  }

  const trimmed = rawInput.trim();
  const masked = maskSessionIdForLog(trimmed);

  if (!trimmed || trimmed === 'session' || trimmed === 'session-' || trimmed.length < 4) {
    throw new SessionIdValidationError(`Invalid sessionId format: ${masked}`, masked);
  }

  if (isDoublePrefixedSessionId(trimmed)) {
    throw new SessionIdValidationError(`DOUBLE_PREFIX_FORBIDDEN: ${masked}`, masked);
  }

  if (CANONICAL_PHONE_SESSION_REGEX.test(trimmed)) {
    return trimmed as CanonicalSessionId;
  }
  if (CANONICAL_PHONE_DIGITS_REGEX.test(trimmed)) {
    return `session-${trimmed}` as CanonicalSessionId;
  }

  const lower = trimmed.toLowerCase();
  const masterDigits = normalizeMasterDigits(fallbackMasterDigits);

  if (MASTER_ALIASES.has(lower)) {
    return `session-${masterDigits}` as CanonicalSessionId;
  }

  const stripped = lower.startsWith('session-') ? trimmed.slice('session-'.length) : trimmed;

  if (/^\*+\d{4}$/.test(stripped)) {
    const last4 = stripped.slice(-4);
    if (masterDigits.endsWith(last4)) {
      return `session-${masterDigits}` as CanonicalSessionId;
    }
    throw new SessionIdValidationError(`Unresolvable masked sessionId: ${masked}`, masked);
  }

  if (/^\*+$/.test(stripped) || stripped.includes('*')) {
    throw new SessionIdValidationError(`Invalid masked sessionId format: ${masked}`, masked);
  }

  const digits = stripped.replace(/\D/g, '');
  if (!DIGITS_PATTERN.test(digits) || /[a-z]/i.test(stripped)) {
    throw new SessionIdValidationError(`Invalid sessionId format: ${masked}`, masked);
  }

  return `session-${digits}` as CanonicalSessionId;
}

/**
 * Resolves raw user/route/service identifiers into canonical `phoneDigits` (`[1-9]\d{6,14}`).
 */
export function resolveCanonicalPhoneDigitsForSession(
  rawInput: unknown,
  fallbackMasterDigits?: string,
): string {
  const canonical = resolveCanonicalSessionId(rawInput, fallbackMasterDigits);
  return canonical.slice('session-'.length);
}
