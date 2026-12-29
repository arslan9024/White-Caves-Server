/**
 * fleetCanonicalIndex.fp.ts — Pure FP codec for canonical phoneDigits identity,
 * LocalAuth clientId resolution, .wwebjs_auth / .wwebjs_auth_backups path rules,
 * findIndex(phoneDigits) positional slot ordering, SHA-256 MSISDN hashing, and AEG-043-P masking.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP) | AEG-043-P
 */

import { createHash } from 'node:crypto';
import path from 'node:path';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
  CANONICAL_PHONE_DIGITS_REGEX,
  CANONICAL_SESSION_ID_PREFIX,
  DOUBLE_PREFIX_REGEX,
  FLEET_INDEX_ERROR_CODES,
  MASKED_MSISDN_FALLBACK,
  MASTER_ALIASES_LOWER,
  QUARANTINE_SUBDIR_NAME,
  SOVEREIGN_MASTER_DIGITS,
  UNDER_REVIEW_RESERVED_DIGITS,
} from './fleetRoles.constants.js';
import type { CanonicalSimAuthPaths } from './fleetRoles.types.js';

import { CanonicalIndexError, type CanonicalIndexErrorCode } from './fleetCanonicalIndex.types.js';
export { CanonicalIndexError, type CanonicalIndexErrorCode };

export function normalizeMsisdnDigits(raw: string): string {
  return String(raw ?? '').replace(/\D/g, '');
}

/**
 * AEG-043-P mandatory MSISDN masking helper:
 * Strips non-digits; returns `***XXXX` when >= 4 digits exist, else `***0000`.
 */
export function maskMsisdnAeg043p(raw: string): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length >= 4) {
    return `***${digits.slice(-4)}`;
  }
  return MASKED_MSISDN_FALLBACK;
}

export function hashMsisdnSha256(raw: string): string {
  const digits = normalizeMsisdnDigits(raw);
  return createHash('sha256').update(digits).digest('hex');
}

export function isDoublePrefixedSessionId(raw: string): boolean {
  return typeof raw === 'string' && DOUBLE_PREFIX_REGEX.test(raw.trim());
}

export function isValidPhoneDigits(raw: unknown): raw is string {
  return typeof raw === 'string' && CANONICAL_PHONE_DIGITS_REGEX.test(raw);
}

export function isReservedSovereignMasterDigits(raw: string): boolean {
  const normalized = normalizePhoneDigits(raw);
  return normalized === SOVEREIGN_MASTER_DIGITS;
}

export function isSovereignMasterPhone(phoneDigits: string, masterDigits: string = SOVEREIGN_MASTER_DIGITS): boolean {
  const trimmed = String(phoneDigits ?? '').trim().toLowerCase();
  if (!trimmed) return false;
  if (MASTER_ALIASES_LOWER.has(trimmed)) return true;
  const normalized = normalizePhoneDigits(trimmed, masterDigits);
  return normalized === masterDigits;
}

export function isReservedUnderReviewDigits(raw: string): boolean {
  const digits = normalizeMsisdnDigits(raw);
  return Boolean(digits) && UNDER_REVIEW_RESERVED_DIGITS.includes(digits);
}

/**
 * Normalizes a raw phone number, `+E164`, `session-<digits>`, or master alias into
 * canonical E.164 digits without `+` (`[1-9]\d{6,14}`).
 * Rejects `session-session-*`, unresolvable `***XXXX` masks, and non-digit legacy tokens.
 */
export function normalizePhoneDigits(
  raw: string,
  masterDigits: string = SOVEREIGN_MASTER_DIGITS,
): string | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed || isDoublePrefixedSessionId(trimmed)) {
    return null;
  }

  const lower = trimmed.toLowerCase();
  if (lower === 'master' || lower === 'session-master' || lower === 'primary' || lower === 'session-primary') {
    return masterDigits;
  }
  const masterLast4 = masterDigits.slice(-4);
  if (masterLast4 && (lower === `***${masterLast4}` || lower === `session-***${masterLast4}`)) {
    return masterDigits;
  }

  if (trimmed.includes('*')) {
    return null;
  }

  const withoutPrefix = trimmed.replace(/^session-/i, '').trim();
  if (!withoutPrefix || /^sim-/i.test(withoutPrefix)) {
    return null;
  }

  const withoutJid = withoutPrefix.replace(/@(?:c\.us|s\.whatsapp\.net|lid)$/i, '');
  if (/[a-z]/i.test(withoutJid)) {
    return null;
  }

  let digits = withoutJid.replace(/\D/g, '');
  if (!digits) {
    return null;
  }
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.length === 10 && digits.startsWith('05')) {
    digits = `971${digits.slice(1)}`;
  } else if (digits.length === 9 && digits.startsWith('5')) {
    digits = `971${digits}`;
  }

  return CANONICAL_PHONE_DIGITS_REGEX.test(digits) ? digits : null;
}

export function assertCanonicalPhoneDigits(
  raw: string,
  masterDigits: string = SOVEREIGN_MASTER_DIGITS,
): string {
  const trimmed = String(raw ?? '').trim();
  if (isDoublePrefixedSessionId(trimmed)) {
    throw new CanonicalIndexError(
      FLEET_INDEX_ERROR_CODES.DOUBLE_PREFIX_FORBIDDEN,
      `Double-prefixed session ID forbidden: ${maskMsisdnAeg043p(trimmed)}`,
    );
  }
  const parsed = normalizePhoneDigits(trimmed, masterDigits);
  if (!parsed) {
    throw new CanonicalIndexError(
      FLEET_INDEX_ERROR_CODES.INVALID_PHONE_DIGITS,
      `Invalid canonical phoneDigits: ${maskMsisdnAeg043p(trimmed)}`,
    );
  }
  return parsed;
}

export function formatPhoneSessionId(phoneDigits: string): string {
  const digits = assertCanonicalPhoneDigits(phoneDigits);
  return `${CANONICAL_SESSION_ID_PREFIX}${digits}`;
}

/**
 * Resolves 0-based positional slot index dynamically via `findIndex(phoneDigits)`.
 */
export function resolveSimSlotIndex<T extends { readonly phoneDigits: string }>(
  items: readonly T[],
  phoneDigits: string,
): number {
  const target = normalizePhoneDigits(phoneDigits) ?? phoneDigits.trim();
  return items.findIndex((item) => item.phoneDigits === target);
}

/**
 * Deterministic ordering: SOVEREIGN_MASTER first, then ascending `phoneDigits`.
 */
export function sortFleetByPhoneDigits<T extends { readonly phoneDigits: string; readonly roleTier?: string }>(
  items: readonly T[],
): T[] {
  return [...items].sort((a, b) => {
    const aMaster = a.roleTier === 'SOVEREIGN_MASTER' || isSovereignMasterPhone(a.phoneDigits) ? 0 : 1;
    const bMaster = b.roleTier === 'SOVEREIGN_MASTER' || isSovereignMasterPhone(b.phoneDigits) ? 0 : 1;
    if (aMaster !== bMaster) return aMaster - bMaster;
    return a.phoneDigits.localeCompare(b.phoneDigits);
  });
}

/**
 * Strips a single leading `session-` and enforces canonical `<phoneDigits>` LocalAuth `clientId`.
 * Rejects empty, `session-session-*`, or malformed IDs.
 */
export function toCanonicalLocalAuthClientId(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    throw new CanonicalIndexError(
      FLEET_INDEX_ERROR_CODES.INVALID_SESSION_ID,
      'Canonical LocalAuth clientId cannot be empty',
    );
  }
  return assertCanonicalPhoneDigits(trimmed);
}

/**
 * Resolves `<authRoot>/session-<phoneDigits>` and rejects `session-session-*`.
 */
export function resolveCanonicalAuthDir(
  authRoot: string,
  phoneDigitsOrSession: string,
): string {
  const digits = assertCanonicalPhoneDigits(phoneDigitsOrSession);
  return path.join(authRoot, formatPhoneSessionId(digits));
}

export function resolveCanonicalSimPaths(params: {
  phoneDigits: string;
  authRoot?: string;
  backupsRoot?: string;
  timestamp?: number;
}): CanonicalSimAuthPaths {
  const phoneDigits = assertCanonicalPhoneDigits(params.phoneDigits);
  const sessionId = formatPhoneSessionId(phoneDigits);
  const authRoot = params.authRoot ?? CANONICAL_AUTH_ROOT_DIR;
  const backupsRoot = params.backupsRoot ?? CANONICAL_BACKUPS_ROOT_DIR;
  const ts = params.timestamp ?? Date.now();
  const archiveFileName = `${phoneDigits}.tar.gz`;
  const sha256FileName = `${archiveFileName}.sha256`;
  const quarantineDir = path.join(backupsRoot, QUARANTINE_SUBDIR_NAME);
  const quarantineBase = `${phoneDigits}-${ts}`;

  return {
    phoneDigits,
    sessionId,
    localAuthClientId: phoneDigits,
    authDir: path.join(authRoot, sessionId),
    archiveFileName,
    archivePath: path.join(backupsRoot, archiveFileName),
    sha256FileName,
    sha256Path: path.join(backupsRoot, sha256FileName),
    quarantineDir,
    quarantineArchivePath: path.join(quarantineDir, `${quarantineBase}.tar.gz`),
    quarantineSha256Path: path.join(quarantineDir, `${quarantineBase}.tar.gz.sha256`),
    quarantineMetaPath: path.join(quarantineDir, `${quarantineBase}.quarantine.json`),
  };
}
