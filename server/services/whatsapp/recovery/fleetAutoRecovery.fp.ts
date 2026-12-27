/**
 * sequenceIndex: 1.1.8.1.1.1419.1.3.3 — Linda WhatsApp Fleet · Recover · Pure FP
 * fleetAutoRecovery.fp.ts — Pure decision & backoff helpers for fleet auto-recovery.
 * AEG-042 (<350 lines, pure FP)
 */

import {
  BASE_RECOVERY_BACKOFF_MS,
  MAX_AUTO_RECOVERY_ATTEMPTS,
} from './fleetAutoRecovery.constants.js';
import type {
  AutoRecoveryAttemptState,
  AutoRecoveryDecision,
} from './fleetAutoRecovery.types.js';

export function computeBackoffMs(attemptIndex: number): number {
  const safeAttempt = Math.max(0, attemptIndex);
  return BASE_RECOVERY_BACKOFF_MS * Math.pow(2, safeAttempt);
}

export function evaluateAutoRecoveryDecision(
  state: AutoRecoveryAttemptState | undefined,
): AutoRecoveryDecision {
  if (!state) {
    return {
      shouldRecover: true,
      reason: 'ALLOWED',
      delayMs: 0,
      nextAttempt: 1,
    };
  }

  if (state.circuitOpen) {
    return {
      shouldRecover: false,
      reason: 'CIRCUIT_OPEN',
      delayMs: 0,
      nextAttempt: state.attempts,
    };
  }

  if (state.attempts >= MAX_AUTO_RECOVERY_ATTEMPTS) {
    return {
      shouldRecover: false,
      reason: 'MAX_ATTEMPTS_REACHED',
      delayMs: 0,
      nextAttempt: state.attempts,
    };
  }

  return {
    shouldRecover: true,
    reason: 'ALLOWED',
    delayMs: computeBackoffMs(state.attempts),
    nextAttempt: state.attempts + 1,
  };
}
