import { FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from '../fleet.constants.js';
/**
 * masterSessionResolver.fp.ts
 * Pure FP module (AEG-046) for resolving masked/alias WhatsApp session identifiers
 * into canonical LocalAuth session IDs, masking logs (AEG-043-P), and classifying state.
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

export const DEFAULT_MASTER_DIGITS = FLEET_MASTER_PHONE_DIGITS;
export const CANONICAL_SESSION_REGEX = /^session-\d{7,15}$/;

export type MasterSessionState =
  | 'READY'
  | 'NEEDS_PAIRING'
  | 'RECOVERING_VAULT'
  | 'QUARANTINED';

export interface SessionStateInput {
  isConnected?: boolean;
  isRecovering?: boolean;
  isQuarantined?: boolean;
  underReview?: boolean;
  hasLocalAuthProfile?: boolean;
  hasValidVaultSnapshot?: boolean;
}

/**
 * Resolves masked or alias identifiers (`***0056`, `session-master`, `master`,
 * `971505760056`, `session-971505760056`) into a canonical `session-<digits>` ID.
 * Throws `Invalid sessionId format` on truncated or malformed inputs (e.g. `ses`).
 */
export function resolveCanonicalMasterSessionId(
  rawId: string,
  masterDigits: string = DEFAULT_MASTER_DIGITS
): string {
  const trimmed = (rawId || '').trim();
  if (!trimmed) {
    throw new Error('Invalid sessionId format: empty identifier');
  }

  const lower = trimmed.toLowerCase();
  if (
    lower === 'master' ||
    lower === FLEET_MASTER_SESSION_ID ||
    lower === '***0056' ||
    lower === 'session-***0056'
  ) {
    return `session-${masterDigits}`;
  }

  if (CANONICAL_SESSION_REGEX.test(trimmed)) {
    return trimmed;
  }

  const digitsOnly = trimmed.replace(/\D/g, '');
  if (digitsOnly.length >= 7 && digitsOnly.length <= 15) {
    const normalized = digitsOnly.startsWith('0') && digitsOnly.length === 10
      ? `971${digitsOnly.slice(1)}`
      : digitsOnly;
    return `session-${normalized}`;
  }

  throw new Error(`Invalid sessionId format: "${trimmed}"`);
}

/**
 * AEG-043-P privacy masker: ensures logs emit `***0056` while internal auth paths
 * receive the canonical `session-971505760056` ID.
 */
export function maskSessionIdForLog(sessionId: string): string {
  const digits = (sessionId || '').replace(/\D/g, '');
  if (digits.length >= 4) {
    return `***${digits.slice(-4)}`;
  }
  return '***0056';
}

/**
 * Pure state classifier for Primary Master / fleet sessions.
 */
export function classifyMasterSessionState(input: SessionStateInput): MasterSessionState {
  if (input.isQuarantined || input.underReview) {
    return 'QUARANTINED';
  }
  if (input.isRecovering) {
    return 'RECOVERING_VAULT';
  }
  if (input.isConnected) {
    return 'READY';
  }
  if (!input.hasLocalAuthProfile && input.hasValidVaultSnapshot) {
    return 'RECOVERING_VAULT';
  }
  return 'NEEDS_PAIRING';
}
