/**
 * sessionIdCodec.fp.ts — Pure FP codec for WhatsApp sessionId <-> clientId <-> disk path.
 * Supports canonical `sim-0..N` / `session-sim-0..N` as well as legacy `session-master` and
 * `session-<digits>` identifiers, while rejecting `session-session-*` double-prefixing.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP) | AEG-043-P (Privacy masking)
 */

import path from 'node:path';
import {
  CANONICAL_SESSION_ID_REGEX,
  CANONICAL_SIM_ID_REGEX,
  SOVEREIGN_MASTER_DIGITS,
  SOVEREIGN_MASTER_SESSION_ID,
  SOVEREIGN_MASTER_SIM_ID,
} from './fleet/fleetRoles.constants.js';
import {
  isDoublePrefixedSessionId,
  maskMsisdnAeg043p,
} from './fleet/fleetCanonicalIndex.fp.js';
import { FLEET_MASTER_DISK_SESSION_ID, FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from './fleet.constants.js';

export const MASTER_SESSION_ID = FLEET_MASTER_SESSION_ID;
const DEFAULT_MASTER_DIGITS = SOVEREIGN_MASTER_DIGITS;
const VALID_SESSION_ID_RE =
  /^(session-master|session-[0-9]{7,15}|[0-9]{7,15}|session-sim-(0|[1-9]\d*)|sim-(0|[1-9]\d*)|session-(?!sim-)[a-z0-9_-]{4,40})$/;
const ANY_SIM_PREFIX_RE = /^(?:session-)?sim-/i;

export function getCanonicalMasterDigits(): string {
  const raw = (
    process.env.WHATSAPP_MASTER_PHONE ||
    process.env.LINDA_MASTER_PHONE ||
    process.env.MASTER_WA_PHONE ||
    DEFAULT_MASTER_DIGITS
  ).replace(/\D/g, '');
  return raw.length >= 7 && raw.length <= 15 ? raw : DEFAULT_MASTER_DIGITS;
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
  if (lower === 'master' || lower === MASTER_SESSION_ID) return true;
  const last4 = masterDigits.slice(-4);
  return Boolean(last4) && (lower === `***${last4}` || lower === `session-***${last4}`);
}

/**
 * Normalizes canonical `sim-0..N` or `session-sim-0..N` identifiers; returns `null` otherwise.
 */
export function normalizeCanonicalSimSession(trimmed: string): string | null {
  if (CANONICAL_SIM_ID_REGEX.test(trimmed)) {
    return `session-${trimmed}`;
  }
  if (CANONICAL_SESSION_ID_REGEX.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Validates canonical WhatsApp sessionId values (`sim-0..N`, `session-sim-0..N`,
 * `session-master`, `session-<digits>`), rejecting `session-session-*` double prefixes.
 */
export function isValidSessionId(sessionId: string): boolean {
  if (typeof sessionId !== 'string') return false;
  const trimmed = sessionId.trim();
  if (!trimmed || isDoublePrefixedSessionId(trimmed)) return false;
  if (ANY_SIM_PREFIX_RE.test(trimmed)) {
    return normalizeCanonicalSimSession(trimmed) !== null;
  }
  return VALID_SESSION_ID_RE.test(trimmed);
}

/**
 * Pure, non-throwing normalization of raw SIM/session identifiers into canonical `session-sim-<N>`
 * or `session-<digits>` with typed status output (TURING-RETURN-STATUS-022).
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
  const canonicalSim = normalizeCanonicalSimSession(trimmed);
  if (canonicalSim) {
    return { ok: true, sessionId: canonicalSim };
  }
  if (ANY_SIM_PREFIX_RE.test(trimmed)) {
    return {
      ok: false,
      code: 'INVALID_SESSION_ID',
      error: `Invalid sessionId format: ${maskSessionIdForLog(trimmed)}`,
    };
  }
  if (isMasterAlias(trimmed, masterDigits)) {
    return { ok: true, sessionId: `session-${masterDigits}` };
  }
  if (isValidSessionId(trimmed)) {
    return { ok: true, sessionId: trimmed };
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 7 && digits.length <= 15) {
    return { ok: true, sessionId: `session-${digits}` };
  }
  return {
    ok: false,
    code: 'INVALID_SESSION_ID',
    error: `Invalid sessionId format: ${maskSessionIdForLog(trimmed)}`,
  };
}

/**
 * Normalizes raw SIM/session identifiers into canonical `session-sim-<N>` (for `sim-0..N` inputs)
 * or `session-<digits>` without truncation. Rejects `session-session-*` double-prefixing.
 */
export function normalizeSessionId(raw: string, masterDigits: string = getCanonicalMasterDigits()): string {
  const result = tryNormalizeSessionId(raw, masterDigits);
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.sessionId;
}

/**
 * Normalizes any fleet disk session identifier (FLEET_MASTER_SESSION_ID, '***0056',
 * FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_DISK_SESSION_ID) to its canonical disk folder ID (FLEET_MASTER_DISK_SESSION_ID).
 */
export function normalizeFleetDiskSessionId(
  input: string,
  masterE164Digits: string = getCanonicalMasterDigits(),
): string {
  return normalizeSessionId(input, masterE164Digits);
}

/**
 * Resolves `sim-0..N`, `session-sim-0..N`, masked, or alias SIM IDs
 * (`***0056`, `session-***0056`, `master`, `session-master`) into canonical session IDs.
 * Maps `sim-0` <-> `session-sim-0` <-> `971505760056` / `master` / `***0056`.
 */
export function resolveCanonicalSimId(
  rawId: string,
  fleetSimIds: readonly string[] = [],
  masterDigits: string = SOVEREIGN_MASTER_DIGITS,
): string | null {
  const trimmed = String(rawId ?? '').trim();
  if (!trimmed || isDoublePrefixedSessionId(trimmed)) return null;

  const canonicalSim = normalizeCanonicalSimSession(trimmed);
  if (canonicalSim) {
    return canonicalSim;
  }
  if (ANY_SIM_PREFIX_RE.test(trimmed)) {
    return null;
  }

  const hasCanonicalMaster =
    fleetSimIds.includes(SOVEREIGN_MASTER_SESSION_ID) ||
    fleetSimIds.includes(SOVEREIGN_MASTER_SIM_ID);
  if (isMasterAlias(trimmed, masterDigits)) {
    return hasCanonicalMaster ? SOVEREIGN_MASTER_SESSION_ID : `session-${masterDigits}`;
  }

  const rawDigits = trimmed.replace(/\D/g, '');
  if (rawDigits === masterDigits && hasCanonicalMaster) {
    return SOVEREIGN_MASTER_SESSION_ID;
  }

  if (trimmed.includes('***')) {
    const suffix = trimmed.replace(/^session-/i, '').replace(/^\*+/, '');
    if (!suffix) return null;
    const match = fleetSimIds.find((id) => id.endsWith(suffix));
    return match ?? null;
  }

  return isValidSessionId(trimmed) ? trimmed : null;
}

/**
 * Strips any duplicate `session-` prefixes (e.g. `session-session-sim-0` -> `session-sim-0`).
 */
export function stripDuplicateSessionPrefix(raw: string): string {
  let value = String(raw ?? '').trim();
  while (/^session-session-/i.test(value)) {
    value = value.replace(/^session-/i, '');
  }
  return value;
}

/**
 * Canonicalizes `sim-0`, `session-sim-0`, `***0056`, `971505760056`, `master`, or `session-master`
 * to `FLEET_MASTER_SESSION_ID`. Strips duplicate `session-` prefixes first.
 */
export function canonicalizeMasterSessionId(
  raw: string,
  masterDigits: string = getCanonicalMasterDigits(),
): string {
  const cleaned = stripDuplicateSessionPrefix(raw);
  const lower = cleaned.toLowerCase();
  if (
    lower === 'sim-0' ||
    lower === 'master' ||
    lower === MASTER_SESSION_ID ||
    isMasterAlias(cleaned, masterDigits) ||
    cleaned.replace(/\D/g, '') === masterDigits
  ) {
    return MASTER_SESSION_ID;
  }
  return cleaned;
}

/**
 * Maps any raw session/sim identifier to a LocalAuth `clientId` without double-prefixing
 * (`session-sim-0` / `sim-0` / `***0056` / `session-master` -> `'master'`, so LocalAuth uses `.wwebjs_auth/session-master`).
 */
export function toCanonicalLocalAuthClientId(
  raw: string,
  masterDigits: string = getCanonicalMasterDigits(),
): string {
  const canonical = canonicalizeMasterSessionId(raw, masterDigits);
  return canonical.startsWith('session-') ? canonical.slice('session-'.length) : canonical;
}

/**
 * Resolves any raw identifier (`+971505760056`, `session-971505760056`, `sim-0`, `master`)
 * to E.164 phone digits as the canonical `LocalAuth` `clientId` (`.wwebjs_auth/session-<phoneDigits>`).
 */
export function toPhoneDigitsClientId(
  raw: string,
  masterDigits: string = getCanonicalMasterDigits(),
): string {
  const canonical = canonicalizeMasterSessionId(raw, masterDigits);
  if (canonical === MASTER_SESSION_ID) return masterDigits;
  const stripped = canonical.startsWith('session-') ? canonical.slice('session-'.length) : canonical;
  const digits = stripped.replace(/\D/g, '');
  if (/^\d{8,15}$/.test(digits) && (stripped.startsWith('+') || /^\d{8,15}$/.test(stripped))) {
    return digits;
  }
  return stripped;
}

/**
 * Maps canonical `sessionId` to `LocalAuth` `clientId`
 * (`session-sim-0` -> `sim-0`, `sim-0` -> `sim-0`, `session-master` -> `971505760056`).
 */
export function toClientId(sessionId: string): string {
  const normalized = normalizeSessionId(sessionId);
  return normalized.startsWith('session-') ? normalized.slice('session-'.length) : normalized;
}

/**
 * Resolves `<authRoot>/session-<id>` (e.g. `<authRoot>/session-sim-0`) and rejects double-prefixing.
 */
export function toSessionDir(authRoot: string, sessionId: string): string {
  const normalized = normalizeSessionId(sessionId);
  if (isDoublePrefixedSessionId(normalized)) {
    throw new Error('DOUBLE_PREFIX_FORBIDDEN: session-session-* is not allowed');
  }
  const folderName = normalized.startsWith('session-') ? normalized : `session-${normalized}`;
  return path.join(authRoot, folderName);
}

/**
 * AEG-043-P privacy masking for logs (`session-971505760056` -> `***0056`, `session-sim-0` -> `session-sim-0`).
 */
export function maskSessionIdForLog(sessionId: string): string {
  const trimmed = String(sessionId ?? '').trim();
  if (
    trimmed === MASTER_SESSION_ID ||
    trimmed === 'master' ||
    CANONICAL_SIM_ID_REGEX.test(trimmed) ||
    CANONICAL_SESSION_ID_REGEX.test(trimmed)
  ) {
    return trimmed;
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 4) {
    return maskMsisdnAeg043p(digits);
  }
  return trimmed;
}
