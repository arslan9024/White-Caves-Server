/**
 * pairingCooldown.fp.ts — Pure FP per-SIM pairing cooldown & HTTP 429 gate.
 * Enforces retryAfterSeconds + 15s safety buffer.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP) | AEG-043-P (Masked identifiers)
 */

export const PAIRING_SAFETY_BUFFER_SECONDS = 15;

export interface PairingCooldownRecord {
  lastPairAttemptAt: number;
  cooldownUntilMs: number;
  reason?: string;
}

export interface PairingGateEvaluation {
  allowed: boolean;
  remainingSeconds: number;
  nextEligibleAtIso: string;
  reason?: string;
}

const cooldownStore = new Map<string, PairingCooldownRecord>();

export function recordPairAttempt(phoneDigits: string, nowMs: number = Date.now()): void {
  const existing = cooldownStore.get(phoneDigits);
  cooldownStore.set(phoneDigits, {
    lastPairAttemptAt: nowMs,
    cooldownUntilMs: existing?.cooldownUntilMs ?? 0,
    reason: existing?.reason,
  });
}

export function recordPairingCooldown429(
  phoneDigits: string,
  retryAfterSeconds: number,
  nowMs: number = Date.now(),
  reason = 'HTTP_429_RATE_LIMIT',
): PairingGateEvaluation {
  const safeRetry = Math.max(0, Math.ceil(retryAfterSeconds));
  const totalWaitMs = (safeRetry + PAIRING_SAFETY_BUFFER_SECONDS) * 1000;
  const cooldownUntilMs = nowMs + totalWaitMs;

  const existing = cooldownStore.get(phoneDigits);
  cooldownStore.set(phoneDigits, {
    lastPairAttemptAt: existing?.lastPairAttemptAt ?? nowMs,
    cooldownUntilMs,
    reason,
  });

  return evaluatePairingGate(phoneDigits, nowMs);
}

export function evaluatePairingGate(
  phoneDigits: string,
  nowMs: number = Date.now(),
): PairingGateEvaluation {
  const record = cooldownStore.get(phoneDigits);
  if (!record || record.cooldownUntilMs <= nowMs) {
    return {
      allowed: true,
      remainingSeconds: 0,
      nextEligibleAtIso: new Date(nowMs).toISOString(),
    };
  }

  const remainingMs = record.cooldownUntilMs - nowMs;
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  return {
    allowed: false,
    remainingSeconds,
    nextEligibleAtIso: new Date(record.cooldownUntilMs).toISOString(),
    reason: record.reason,
  };
}

export function clearPairingCooldown(phoneDigits: string): void {
  cooldownStore.delete(phoneDigits);
}
