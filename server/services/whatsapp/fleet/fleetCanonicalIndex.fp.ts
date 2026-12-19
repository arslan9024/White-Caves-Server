/**
 * fleetCanonicalIndex.fp.ts — Pure FP codec for canonical sim-0..N indexing,
 * LocalAuth clientId resolution, .wwebjs_auth / .wwebjs_auth_backups path rules,
 * SHA-256 MSISDN hashing, and AEG-043-P masking.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP) | AEG-043-P
 */

import { createHash } from 'node:crypto';
import path from 'node:path';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
  CANONICAL_SESSION_ID_REGEX,
  CANONICAL_SESSION_SIM_PREFIX,
  CANONICAL_SIM_ID_PREFIX,
  CANONICAL_SIM_ID_REGEX,
  DOUBLE_PREFIX_REGEX,
  FLEET_INDEX_ERROR_CODES,
  MASKED_MSISDN_FALLBACK,
  MASKED_MSISDN_PREFIX,
  QUARANTINE_SUBDIR_NAME,
  SOVEREIGN_MASTER_DIGITS,
  UNDER_REVIEW_RESERVED_DIGITS,
} from './fleetRoles.constants.js';
import type { CanonicalSimAuthPaths } from './fleetRoles.types.js';

export type CanonicalIndexErrorCode =
  (typeof FLEET_INDEX_ERROR_CODES)[keyof typeof FLEET_INDEX_ERROR_CODES];

export class CanonicalIndexError extends Error {
  public readonly code: CanonicalIndexErrorCode;

  constructor(code: CanonicalIndexErrorCode, message: string) {
    super(message);
    this.name = 'CanonicalIndexError';
    this.code = code;
  }
}

export function normalizeMsisdnDigits(raw: string): string {
  return String(raw ?? '').replace(/\D/g, '');
}

/**
 * AEG-043-P mandatory MSISDN masking helper:
 * Strips non-digits; returns `***XXXX` when >= 4 digits exist, else `***0000`.
 */
export function maskMsisdnAeg043p(raw: string): string {
  const digits = normalizeMsisdnDigits(raw);
  if (digits.length >= 4) {
    return `${MASKED_MSISDN_PREFIX}${digits.slice(-4)}`;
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

export function isValidCanonicalSimIndex(simIndex: unknown): simIndex is number {
  return typeof simIndex === 'number' && Number.isInteger(simIndex) && simIndex >= 0;
}

export function isReservedSovereignMasterDigits(raw: string): boolean {
  return normalizeMsisdnDigits(raw) === SOVEREIGN_MASTER_DIGITS;
}

export function isReservedUnderReviewDigits(raw: string): boolean {
  const digits = normalizeMsisdnDigits(raw);
  return Boolean(digits) && UNDER_REVIEW_RESERVED_DIGITS.includes(digits);
}

/**
 * Parses `0`, `'0'`, `'sim-0'`, or `'session-sim-0'` into integer `0..N`.
 * Rejects leading zeros (`sim-01`), negative numbers, and `session-session-*`.
 */
export function parseCanonicalSimIndex(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return isValidCanonicalSimIndex(raw) ? raw : null;
  }
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || isDoublePrefixedSessionId(trimmed)) {
    return null;
  }
  if (/^(0|[1-9]\d*)$/.test(trimmed)) {
    return Number(trimmed);
  }
  const simMatch = trimmed.match(CANONICAL_SIM_ID_REGEX);
  if (simMatch) {
    return Number(simMatch[1]);
  }
  const sessionMatch = trimmed.match(CANONICAL_SESSION_ID_REGEX);
  if (sessionMatch) {
    return Number(sessionMatch[1]);
  }
  return null;
}

export function assertCanonicalSimIndex(simIndexOrId: number | string): number {
  if (typeof simIndexOrId === 'string' && isDoublePrefixedSessionId(simIndexOrId)) {
    throw new CanonicalIndexError(
      FLEET_INDEX_ERROR_CODES.DOUBLE_PREFIX_FORBIDDEN,
      `Double-prefixed session ID forbidden: ${maskMsisdnAeg043p(simIndexOrId)}`,
    );
  }
  const parsed = parseCanonicalSimIndex(simIndexOrId);
  if (parsed === null) {
    throw new CanonicalIndexError(
      FLEET_INDEX_ERROR_CODES.INVALID_SIM_INDEX,
      `Invalid canonical SIM index: ${String(simIndexOrId)}`,
    );
  }
  return parsed;
}

export function formatCanonicalSimId(simIndex: number): string {
  const index = assertCanonicalSimIndex(simIndex);
  return `${CANONICAL_SIM_ID_PREFIX}${index}`;
}

export function formatCanonicalSessionId(simIndex: number): string {
  const index = assertCanonicalSimIndex(simIndex);
  return `${CANONICAL_SESSION_SIM_PREFIX}${index}`;
}

/**
 * Strips a single leading `session-` and enforces canonical `sim-<N>` LocalAuth `clientId`.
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
  if (isDoublePrefixedSessionId(trimmed)) {
    throw new CanonicalIndexError(
      FLEET_INDEX_ERROR_CODES.DOUBLE_PREFIX_FORBIDDEN,
      'Double-prefixed session-session-* identifier is forbidden',
    );
  }
  const stripped = trimmed.startsWith('session-') ? trimmed.slice('session-'.length) : trimmed;
  if (!CANONICAL_SIM_ID_REGEX.test(stripped)) {
    throw new CanonicalIndexError(
      FLEET_INDEX_ERROR_CODES.INVALID_SESSION_ID,
      `Invalid canonical LocalAuth clientId: ${stripped}`,
    );
  }
  return stripped;
}

/**
 * Resolves `<authRoot>/session-sim-<N>` and rejects `session-session-*`.
 */
export function resolveCanonicalAuthDir(
  authRoot: string,
  simIndexOrId: number | string,
): string {
  const index = assertCanonicalSimIndex(simIndexOrId);
  return path.join(authRoot, formatCanonicalSessionId(index));
}

export function resolveCanonicalSimPaths(params: {
  simIndexOrId: number | string;
  authRoot?: string;
  backupsRoot?: string;
  timestamp?: number;
}): CanonicalSimAuthPaths {
  const simIndex = assertCanonicalSimIndex(params.simIndexOrId);
  const simId = formatCanonicalSimId(simIndex);
  const sessionId = formatCanonicalSessionId(simIndex);
  const authRoot = params.authRoot ?? CANONICAL_AUTH_ROOT_DIR;
  const backupsRoot = params.backupsRoot ?? CANONICAL_BACKUPS_ROOT_DIR;
  const ts = params.timestamp ?? Date.now();
  const archiveFileName = `${simId}.tar.gz`;
  const sha256FileName = `${archiveFileName}.sha256`;
  const quarantineDir = path.join(backupsRoot, QUARANTINE_SUBDIR_NAME);
  const quarantineBase = `${simId}-${ts}`;

  return {
    simIndex,
    simId,
    sessionId,
    localAuthClientId: simId,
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
