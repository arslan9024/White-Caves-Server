/**
 * Pure FP policy helpers for Auto-Recovery Watchdog & Reconnect Orchestration.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP)
 */

import { CANONICAL_PHONE_DIGITS_REGEX } from '../fleet/fleetRoles.constants.js';

export type BootErrorCode =
  | 'LOCK_BUSY'
  | 'VAULT_CORRUPT'
  | 'BROWSER_TIMEOUT'
  | 'AUTH_EXPIRED';

export interface AutoHealDecisionInput {
  readonly phoneDigits: string;
  readonly status: string;
  readonly attemptCount: number;
  readonly lastAttemptAtMs: number;
  readonly nowMs: number;
  readonly isPaused: boolean;
  readonly isLocked: boolean;
}

export interface AutoHealDecision {
  readonly shouldHeal: boolean;
  readonly reason: string;
  readonly nextBackoffMs: number;
}

/**
 * Extracts canonical E.164 phoneDigits (`[1-9]\d{6,14}`) from raw or `session-<digits>` input.
 * Returns null if not a valid phoneDigits identifier.
 */
export function parseCanonicalPhoneDigits(raw: string): string | null {
  const stripped = raw.trim().replace(/^session-/i, '');
  return CANONICAL_PHONE_DIGITS_REGEX.test(stripped) ? stripped : null;
}

/**
 * Computes exponential backoff with ±20% jitter.
 */
export function computeReconnectBackoffMs(
  attemptCount: number,
  baseMs = 5_000,
  maxMs = 300_000,
  randomFactor = 0.5
): number {
  const exp = Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, attemptCount)));
  const jitterMultiplier = 0.8 + randomFactor * 0.4; // [0.8, 1.2]
  return Math.round(exp * jitterMultiplier);
}

/**
 * Classifies raw error messages into structured BootErrorCode values.
 */
export function classifyBootErrorCode(errorMessage: string): BootErrorCode {
  const msg = errorMessage.toLowerCase();
  if (msg.includes('eperm') || msg.includes('ebusy') || msg.includes('lock')) {
    return 'LOCK_BUSY';
  }
  if (msg.includes('sha256') || msg.includes('corrupt') || msg.includes('tar')) {
    return 'VAULT_CORRUPT';
  }
  if (msg.includes('auth') || msg.includes('pairing') || msg.includes('logged_out')) {
    return 'AUTH_EXPIRED';
  }
  return 'BROWSER_TIMEOUT';
}

/**
 * Pure evaluator determining whether a SIM should be auto-healed on this tick.
 */
export function shouldAutoHealSim(
  input: AutoHealDecisionInput,
  randomFactor = 0.5
): AutoHealDecision {
  if (input.isPaused) {
    return { shouldHeal: false, reason: 'PAUSED', nextBackoffMs: 0 };
  }
  if (input.isLocked) {
    return { shouldHeal: false, reason: 'ACTIVE_LOCK', nextBackoffMs: 0 };
  }
  if (input.status === 'AUTH_EXPIRED' || input.status === 'NEEDS_PAIRING') {
    return { shouldHeal: false, reason: 'CIRCUIT_BREAKER_AUTH', nextBackoffMs: 0 };
  }
  const nextBackoffMs = computeReconnectBackoffMs(input.attemptCount, 5_000, 300_000, randomFactor);
  if (input.nowMs - input.lastAttemptAtMs < nextBackoffMs) {
    return { shouldHeal: false, reason: 'BACKOFF_ACTIVE', nextBackoffMs };
  }
  return { shouldHeal: true, reason: 'ELIGIBLE', nextBackoffMs };
}
