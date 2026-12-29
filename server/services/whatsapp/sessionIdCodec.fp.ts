/**
 * sessionIdCodec.fp.ts — Pure FP codec for WhatsApp phoneDigits <-> sessionId <-> clientId <-> disk path.
 * Uses canonical `phoneDigits` (`[1-9]\d{6,14}`) and `session-${phoneDigits}` while supporting
 * master alias (`session-master` -> `session-971505760056`) and rejecting `session-session-*` double-prefixing.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP) | AEG-043-P (Privacy masking)
 */

import path from 'node:path';
import {
  CANONICAL_PHONE_DIGITS_REGEX,
  CANONICAL_PHONE_SESSION_REGEX,
  SOVEREIGN_MASTER_DIGITS,
  SOVEREIGN_MASTER_SESSION_ID,
} from './fleet/fleetRoles.constants.js';
import {
  formatPhoneSessionId,
  isDoublePrefixedSessionId,
  isSovereignMasterPhone,
  maskMsisdnAeg043p,
  normalizePhoneDigits,
  resolveSimSlotIndex,
} from './fleet/fleetCanonicalIndex.fp.js';
import { FLEET_MASTER_SESSION_ID } from './fleet.constants.js';

export {
  formatPhoneSessionId,
  isSovereignMasterPhone,
  normalizePhoneDigits,
  resolveSimSlotIndex,
};

export const MASTER_SESSION_ID = FLEET_MASTER_SESSION_ID;
const DEFAULT_MASTER_DIGITS = SOVEREIGN_MASTER_DIGITS;
const VALID_SESSION_ID_RE =
  /^(session-master|session-[1-9]\d{6,14}|[1-9]\d{6,14}|linda-outreach-control)$/;

export function getCanonicalMasterDigits(): string {
  const raw = (
    process.env.WHATSAPP_MASTER_PHONE ||
    process.env.LINDA_MASTER_PHONE ||
    process.env.MASTER_WA_PHONE ||
    DEFAULT_MASTER_DIGITS
  ).replace(/\D/g, '');
  return CANONICAL_PHONE_DIGITS_REGEX.test(raw) ? raw : DEFAULT_MASTER_DIGITS;
}

export type SessionIdNormalizationResult =
  | { readonly ok: true; readonly sessionId: string }
  | { readonly ok: false; readonly code: string; readonly error: string };

/**
 * Dynamically checks whether a raw identifier is a master alias (`master`, `session-master`,
 * `***<last4>`, or `session-***<last4>`) for the given master digits.
 */
export function isMasterAlias(value: string, masterDigits: string = getCanonicalMasterDigits()): boolean {
  const lower = value.trim().toLowerCase();
  if (lower === 'master' || lower === MASTER_SESSION_ID || lower === 'primary' || lower === 'session-primary') {
    return true;
  }
  const last4 = masterDigits.slice(-4);
  return Boolean(last4) && (lower === `***${last4}` || lower === `session-***${last4}`);
}

/**
 * Validates canonical WhatsApp sessionId values (`session-master`, `session-<phoneDigits>`,
 * `<phoneDigits>`, `linda-outreach-control`), rejecting `session-session-*` double prefixes and legacy slot tokens.
 */
export function isValidSessionId(sessionId: string): boolean {
  if (typeof sessionId !== 'string') return false;
  const trimmed = sessionId.trim();
  if (!trimmed || isDoublePrefixedSessionId(trimmed)) return false;
  return VALID_SESSION_ID_RE.test(trimmed);
}

/**
 * Pure, non-throwing normalization of raw phone/session identifiers into canonical `session-<phoneDigits>`
 * with typed status output (TURING-RETURN-STATUS-022).
 */
export function tryNormalizeSessionId(
  raw: string,
  masterDigits: string = getCanonicalMasterDigits(),
): SessionIdNormalizationResult {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { ok: false, code: 'EMPTY_SESSION_ID', error: 'Invalid sessionId format: empty' };
  }
  if (isDoublePrefixedSessionId(trimmed)) {
    return {
      ok: false,
      code: 'DOUBLE_PREFIX_FORBIDDEN',
      error: 'DOUBLE_PREFIX_FORBIDDEN: session-session-* is not allowed',
    };
  }
  if (trimmed === 'linda-outreach-control') {
    return { ok: true, sessionId: trimmed };
  }
  if (isMasterAlias(trimmed, masterDigits)) {
    return { ok: true, sessionId: `session-${masterDigits}` };
  }
  const digits = normalizePhoneDigits(trimmed, masterDigits);
  if (digits) {
    return { ok: true, sessionId: `session-${digits}` };
  }
  return {
    ok: false,
    code: 'INVALID_SESSION_ID',
    error: `Invalid sessionId format: ${maskSessionIdForLog(trimmed)}`,
  };
}

/**
 * Normalizes raw phone/session identifiers into canonical `session-<phoneDigits>`.
 * Rejects `session-session-*` double-prefixing and invalid tokens.
 */
export function normalizeSessionId(raw: string, masterDigits: string = getCanonicalMasterDigits()): string {
  const result = tryNormalizeSessionId(raw, masterDigits);
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.sessionId;
}

/**
 * Normalizes any fleet disk session identifier (`session-master`, `***0056`,
 * `971505760056`, `session-971505760056`) to its canonical disk folder ID (`session-${phoneDigits}`).
 */
export function normalizeFleetDiskSessionId(
  input: string,
  masterE164Digits: string = getCanonicalMasterDigits(),
): string {
  return normalizeSessionId(input, masterE164Digits);
}

/**
 * Resolves raw phone digits, `+E164`, `session-<digits>`, masked (`***XXXX`), or master aliases
 * into canonical `phoneDigits`, or `null` if invalid/unresolvable.
 */
export function resolveCanonicalPhoneDigits(
  rawId: string,
  fleetPhoneDigits: readonly string[] = [],
  masterDigits: string = getCanonicalMasterDigits(),
): string | null {
  const trimmed = String(rawId ?? '').trim();
  if (!trimmed || isDoublePrefixedSessionId(trimmed)) return null;

  if (isMasterAlias(trimmed, masterDigits)) {
    return masterDigits;
  }

  if (trimmed.includes('***')) {
    const suffix = trimmed.replace(/^session-/i, '').replace(/^\*+/, '');
    if (!suffix) return null;
    const matched = fleetPhoneDigits.find((digits) => digits.endsWith(suffix));
    return matched ?? null;
  }

  return normalizePhoneDigits(trimmed, masterDigits);
}

/**
 * Strips any duplicate `session-` prefixes (e.g. `session-session-971...` -> `session-971...`).
 */
export function stripDuplicateSessionPrefix(raw: string): string {
  let value = String(raw ?? '').trim();
  while (/^session-session-/i.test(value)) {
    value = value.replace(/^session-/i, '');
  }
  return value;
}

/**
 * Canonicalizes `***0056`, `971505760056`, `master`, or `session-master`
 * to `FLEET_MASTER_SESSION_ID`. Strips duplicate `session-` prefixes first.
 */
export function canonicalizeMasterSessionId(
  raw: string,
  masterDigits: string = getCanonicalMasterDigits(),
): string {
  const cleaned = stripDuplicateSessionPrefix(raw);
  const lower = cleaned.toLowerCase();
  if (
    lower === 'master' ||
    lower === MASTER_SESSION_ID ||
    isMasterAlias(cleaned, masterDigits) ||
    normalizePhoneDigits(cleaned, masterDigits) === masterDigits
  ) {
    return MASTER_SESSION_ID;
  }
  return cleaned;
}

/**
 * Resolves any raw identifier (`+971505760056`, `session-971505760056`, `master`, `session-master`)
 * to E.164 `phoneDigits` as the canonical `LocalAuth` `clientId` (`.wwebjs_auth/session-<phoneDigits>`).
 */
export function toPhoneDigitsClientId(
  raw: string,
  masterDigits: string = getCanonicalMasterDigits(),
): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    throw new Error('Invalid phoneDigits: empty');
  }
  if (isDoublePrefixedSessionId(trimmed)) {
    throw new Error('DOUBLE_PREFIX_FORBIDDEN: session-session-* is not allowed');
  }
  const digits = normalizePhoneDigits(trimmed, masterDigits);
  if (!digits) {
    throw new Error(`Invalid phoneDigits format: ${maskSessionIdForLog(trimmed)}`);
  }
  return digits;
}

/**
 * Maps any raw session/phone identifier to canonical LocalAuth `clientId` (`<phoneDigits>`).
 */
export function toCanonicalLocalAuthClientId(
  raw: string,
  masterDigits: string = getCanonicalMasterDigits(),
): string {
  return toPhoneDigitsClientId(raw, masterDigits);
}

/**
 * Maps canonical `sessionId` to `LocalAuth` `clientId` (`session-master` -> `971505760056`).
 */
export function toClientId(sessionId: string): string {
  const normalized = normalizeSessionId(sessionId);
  return normalized.startsWith('session-') ? normalized.slice('session-'.length) : normalized;
}

/**
 * Resolves `<authRoot>/session-<phoneDigits>` and rejects double-prefixing.
 */
export function toSessionDir(authRoot: string, sessionId: string): string {
  const normalized = normalizeSessionId(sessionId);
  if (isDoublePrefixedSessionId(normalized)) {
    throw new Error('DOUBLE_PREFIX_FORBIDDEN: session-session-* is not allowed');
  }
  const folderName = CANONICAL_PHONE_SESSION_REGEX.test(normalized)
    ? normalized
    : `session-${normalized}`;
  return path.join(authRoot, folderName);
}

/**
 * AEG-043-P privacy masking for logs (`session-971505760056` -> `***0056`, `session-master` -> `session-master`).
 */
export function maskSessionIdForLog(sessionId: string): string {
  const trimmed = String(sessionId ?? '').trim();
  if (
    trimmed === SOVEREIGN_MASTER_SESSION_ID ||
    trimmed === 'master' ||
    trimmed === 'linda-outreach-control'
  ) {
    return trimmed;
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 4) {
    return maskMsisdnAeg043p(digits);
  }
  return trimmed;
}
