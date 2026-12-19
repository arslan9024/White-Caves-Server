/**
 * recovery/sessionIdCodec.fp.ts — Pure FP session identifier resolver for recovery & reconnect.
 * Supports canonical `sim-0..N` / `session-sim-0..N` alongside legacy `session-<digits>` and
 * master aliases, while rejecting `session-session-*` double-prefixing.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP) | AEG-043-P
 */

import {
  CANONICAL_SESSION_ID_REGEX,
  CANONICAL_SIM_ID_REGEX,
  SOVEREIGN_MASTER_DIGITS,
} from '../fleet/fleetRoles.constants.js';
import { isDoublePrefixedSessionId } from '../fleet/fleetCanonicalIndex.fp.js';

export type CanonicalSessionId = string & { readonly __brand: 'CanonicalSessionId' };

const DEFAULT_MASTER_DIGITS = SOVEREIGN_MASTER_DIGITS;
const MASTER_ALIASES = new Set(['master', 'session-master', 'primary', 'session-primary']);
const DIGITS_PATTERN = /^\d{7,15}$/;

export class SessionIdValidationError extends Error {
  public readonly code = 'INVALID_SESSION_ID' as const;
  public readonly maskedInput: string;

  constructor(message: string, maskedInput: string) {
    super(message);
    this.name = 'SessionIdValidationError';
    this.maskedInput = maskedInput;
  }
}

export function maskSessionIdForLog(sessionId: string): string {
  const trimmed = sessionId.trim();
  if (!trimmed) return '<empty>';
  if (CANONICAL_SIM_ID_REGEX.test(trimmed)) {
    return `session-${trimmed}`;
  }
  if (CANONICAL_SESSION_ID_REGEX.test(trimmed)) {
    return trimmed;
  }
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
 * Resolves raw user/route/service session identifiers into a branded CanonicalSessionId:
 * `session-sim-<N>` for `sim-0..N` / `session-sim-0..N`, or `session-<7..15 digits>` for legacy IDs.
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

  if (CANONICAL_SIM_ID_REGEX.test(trimmed)) {
    return `session-${trimmed}` as CanonicalSessionId;
  }
  if (CANONICAL_SESSION_ID_REGEX.test(trimmed)) {
    return trimmed as CanonicalSessionId;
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
  if (!DIGITS_PATTERN.test(digits)) {
    throw new SessionIdValidationError(`Invalid sessionId format: ${masked}`, masked);
  }

  return `session-${digits}` as CanonicalSessionId;
}
