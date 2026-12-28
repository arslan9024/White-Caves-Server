/**
 * resolveCanonicalSessionId.fp.ts — Pure functional canonical session ID & path resolver.
 * Unifies `session-master`, `***0056`, and `session-971505760056` into `.linda-sessions/`.
 * AEG-042 (<350 lines) | AEG-046 (pure FP) | AEG-043-P (masked telemetry)
 */

import path from 'node:path';
import { FLEET_AUTH_DIR, FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from './fleet.constants.js';

export const DEFAULT_MASTER_PHONE_DIGITS = FLEET_MASTER_PHONE_DIGITS;
export const DEFAULT_SESSIONS_DIR_NAME = FLEET_AUTH_DIR;

/**
 * Resolves any session alias (`session-master`, `master`, `***0056`, `971505760056`,
 * `session-971505760056`) to its canonical `session-<digits>` folder name.
 */
export function resolveCanonicalSessionId(
  rawId: string,
  masterPhoneDigits: string = DEFAULT_MASTER_PHONE_DIGITS,
): string {
  const trimmed = rawId.trim();
  if (!trimmed) {
    return `session-${masterPhoneDigits}`;
  }

  const lower = trimmed.toLowerCase();
  const masterSuffix = masterPhoneDigits.slice(-4);

  if (
    lower === FLEET_MASTER_SESSION_ID ||
    lower === 'master' ||
    lower === `***${masterSuffix}` ||
    lower === masterSuffix ||
    lower === masterPhoneDigits ||
    lower === `session-${masterPhoneDigits}`
  ) {
    return `session-${masterPhoneDigits}`;
  }

  if (lower.startsWith('session-')) {
    return trimmed;
  }

  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 7) {
    return `session-${digits}`;
  }

  return `session-${trimmed}`;
}

/**
 * Resolves the absolute directory path inside `.linda-sessions/` for any session alias.
 */
export function resolveCanonicalSessionDir(
  sessionsRoot: string,
  rawId: string,
  masterPhoneDigits: string = DEFAULT_MASTER_PHONE_DIGITS,
): string {
  const canonicalId = resolveCanonicalSessionId(rawId, masterPhoneDigits);
  return path.join(sessionsRoot, canonicalId);
}

/**
 * Masks a session identifier for logs, TUI, and API telemetry (AEG-043-P).
 */
export function maskSessionIdForTelemetry(rawId: string): string {
  const digits = rawId.replace(/\D/g, '');
  if (digits.length >= 4) {
    return `***${digits.slice(-4)}`;
  }
  return rawId;
}
