/**
 * sessionPathCodec.fp.ts — Pure functional E.164 session ID & path resolution codec.
 * AEG-042 (<350 lines) | AEG-043-P (Masked Identifiers) | AEG-046 (Pure FP)
 */

import path from 'node:path';
import {
  AUTH_ROOT_DIR,
  BACKUP_ROOT_DIR,
  EXPLICIT_LOGOUT_REASONS,
  RETIRED_SUBDIR,
  SESSION_PREFIX,
} from './sessionPersistence.constants.js';

export interface CanonicalSessionPaths {
  readonly e164Digits: string;
  readonly sessionId: string;
  readonly activeDir: string;
  readonly backupArchive: string;
  readonly backupChecksum: string;
  readonly retiredDir: string;
}

/**
 * Strips `+`, spaces, dashes, `@c.us`, and `session-` prefixes, then validates
 * UAE/international E.164 digit length (7..15 digits).
 */
export function normalizeE164Digits(rawPhone: string): string {
  const stripped = String(rawPhone ?? '')
    .trim()
    .replace(/^session-/i, '')
    .replace(/@c\.us$/i, '')
    .replace(/[\s\-()+]/g, '');

  if (!/^\d{7,15}$/.test(stripped)) {
    throw new Error(`Invalid E.164 phone number: "${maskPhoneAeg043p(rawPhone)}"`);
  }
  return stripped;
}

/**
 * Always returns canonical `session-<e164Digits>` (e.g. `session-971505760056`).
 */
export function resolveCanonicalSessionId(rawPhone: string): string {
  const digits = normalizeE164Digits(rawPhone);
  return `${SESSION_PREFIX}${digits}`;
}

/**
 * Dynamically resolves active, backup, checksum, and retired paths for an E.164 number.
 */
export function resolveSessionPaths(
  baseDir: string,
  rawPhone: string,
  timestampMs = Date.now(),
): CanonicalSessionPaths {
  const e164Digits = normalizeE164Digits(rawPhone);
  const sessionId = `${SESSION_PREFIX}${e164Digits}`;

  return {
    e164Digits,
    sessionId,
    activeDir: path.join(baseDir, AUTH_ROOT_DIR, sessionId),
    backupArchive: path.join(baseDir, BACKUP_ROOT_DIR, `${e164Digits}.tar.gz`),
    backupChecksum: path.join(baseDir, BACKUP_ROOT_DIR, `${e164Digits}.tar.gz.sha256`),
    retiredDir: path.join(baseDir, AUTH_ROOT_DIR, RETIRED_SUBDIR, `${e164Digits}-${timestampMs}`),
  };
}

/**
 * Returns `true` ONLY if `disconnectReason` is an explicit WhatsApp invalidation
 * (`LOGOUT`, `UNPAIRED`, `CONFLICT`, `TOS_BLOCK`) or if no valid backup exists.
 * Never quarantines on `RESTART`, `TIMEOUT`, or `CRASH`.
 */
export function shouldQuarantineSession(
  disconnectReason: string | null,
  hasValidBackup: boolean,
): boolean {
  const normalized = String(disconnectReason ?? '').trim().toUpperCase();
  if ((EXPLICIT_LOGOUT_REASONS as readonly string[]).includes(normalized)) {
    return true;
  }
  if (normalized === 'RESTART' || normalized === 'TIMEOUT' || normalized === 'CRASH') {
    return false;
  }
  return !hasValidBackup;
}

/**
 * AEG-043-P privacy masking for logs (e.g. `+971***0056`).
 */
export function maskPhoneAeg043p(rawPhone: string): string {
  const digits = String(rawPhone ?? '').replace(/\D/g, '');
  if (digits.length < 4) return '***';
  const prefix = digits.startsWith('971') ? '+971' : '+';
  return `${prefix}***${digits.slice(-4)}`;
}
