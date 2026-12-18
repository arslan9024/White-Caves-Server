/**
 * sessionIdCodec.fp.ts — Pure FP codec for WhatsApp sessionId <-> clientId <-> disk path.
 * Preserves full `session-master` and `session-<digits>` identifiers without truncation.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP) | AEG-043-P (Privacy masking)
 */

import path from 'node:path';

export const MASTER_SESSION_ID = 'session-master' as const;
const DEFAULT_MASTER_DIGITS = '971505760056';
const VALID_SESSION_ID_RE = /^(session-master|session-[0-9]{7,15}|session-[a-z0-9_-]{4,40}|sim-[1-9][0-9]?)$/;

export function getCanonicalMasterDigits(): string {
  const raw = (
    process.env.WHATSAPP_MASTER_PHONE ||
    process.env.LINDA_MASTER_PHONE ||
    process.env.MASTER_WA_PHONE ||
    DEFAULT_MASTER_DIGITS
  ).replace(/\D/g, '');
  return raw.length >= 7 && raw.length <= 15 ? raw : DEFAULT_MASTER_DIGITS;
}

/**
 * Validates canonical WhatsApp sessionId values (`session-master`, `session-<digits>`, `sim-<n>`).
 */
export function isValidSessionId(sessionId: string): boolean {
  return typeof sessionId === 'string' && VALID_SESSION_ID_RE.test(sessionId.trim());
}

/**
 * Normalizes raw SIM/session identifiers into canonical `session-<digits>` without slicing.
 * Maps `master` / `session-master` canonically to `session-<masterE164Digits>`.
 */
export function normalizeSessionId(raw: string, masterDigits = getCanonicalMasterDigits()): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Invalid sessionId format: empty');
  }
  const lower = trimmed.toLowerCase();
  if (lower === 'master' || lower === MASTER_SESSION_ID || lower === '***0056' || lower === 'session-***0056') {
    return `session-${masterDigits}`;
  }
  if (isValidSessionId(trimmed)) {
    return trimmed;
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 7 && digits.length <= 15) {
    return `session-${digits}`;
  }
  throw new Error(`Invalid sessionId format: ${maskSessionIdForLog(trimmed)}`);
}

/**
 * Resolves masked or alias SIM IDs (`***0056`, `session-***0056`, `master`, `session-master`)
 * into a canonical `session-<digits>` ID. Returns `null` if a masked `***` ID cannot be resolved.
 */
export function resolveCanonicalSimId(
  rawId: string,
  fleetSimIds: readonly string[] = [],
  masterDigits = '971505760056'
): string | null {
  const trimmed = String(rawId ?? '').trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (
    lower === 'master' ||
    lower === MASTER_SESSION_ID ||
    lower === '***0056' ||
    lower === 'session-***0056'
  ) {
    return `session-${masterDigits}`;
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
 * Maps canonical `sessionId` to `LocalAuth` `clientId` (e.g. `session-master` -> `master`).
 */
export function toClientId(sessionId: string): string {
  const normalized = normalizeSessionId(sessionId);
  return normalized.startsWith('session-') ? normalized.slice('session-'.length) : normalized;
}

/**
 * Resolves the `.wwebjs_auth/session-<id>` directory path for a validated `sessionId`.
 */
export function toSessionDir(authRoot: string, sessionId: string): string {
  const normalized = normalizeSessionId(sessionId);
  const folderName = normalized.startsWith('session-') ? normalized : `session-${normalized}`;
  return path.join(authRoot, folderName);
}

/**
 * AEG-043-P privacy masking for logs (`session-971505760056` -> `***0056`).
 */
export function maskSessionIdForLog(sessionId: string): string {
  const trimmed = sessionId.trim();
  if (trimmed === MASTER_SESSION_ID || trimmed === 'master') {
    return MASTER_SESSION_ID;
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 4) {
    return `***${digits.slice(-4)}`;
  }
  return trimmed;
}
