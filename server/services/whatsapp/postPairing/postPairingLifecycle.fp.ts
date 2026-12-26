/**
 * postPairingLifecycle.fp.ts — Pure FP policies for the 12-Point Post-Pairing Lifecycle.
 * AEG-042 (12-Way Pure FP — zero I/O) | AEG-046
 */

import {
  POST_PAIRING_BACKOFF_BASE_MS,
  POST_PAIRING_FAIL_FAST_REASONS,
  POST_PAIRING_MAX_RECONNECT_ATTEMPTS,
} from './postPairingLifecycle.constants.js';
import type { PostPairingStage } from './postPairingLifecycle.types.js';

/** Lock hygiene must only run on startup/teardown, never while READY. */
export function canRunLockHygiene(stage: PostPairingStage): boolean {
  return stage !== 'READY';
}

/** Fail-fast to NEEDS_PAIRING on terminal auth/rate-limit reasons or exhausted attempts. */
export function shouldFailFastToNeedsPairing(reason: string, attempt: number): boolean {
  const normalized = reason.trim().toUpperCase();
  if (POST_PAIRING_FAIL_FAST_REASONS.has(normalized)) return true;
  return attempt >= POST_PAIRING_MAX_RECONNECT_ATTEMPTS;
}

/** Bounded exponential backoff (ms) for transient disconnect recovery. */
export function computeReconnectBackoffMs(attempt: number): number {
  const safeAttempt = Math.max(1, Math.min(attempt, POST_PAIRING_MAX_RECONNECT_ATTEMPTS));
  return POST_PAIRING_BACKOFF_BASE_MS * 2 ** (safeAttempt - 1);
}
