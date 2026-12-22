/**
 * @file server/services/whatsapp/ChromiumLockCleaner.fp.ts
 * @description Canonical facade over `chromiumLockHygiene.fp.ts` + pure WWEBJS
 * 60s heartbeat and jittered recovery backoff (5s -> 15s -> 45s -> 2m, max 5 retries).
 * @governance AEG-042 (< 350 lines), AEG-046 (Pure FP helpers)
 */

export {
  CHROMIUM_LOCK_FILES,
  cleanScopedSessionLocks,
  isPidAlive,
  readScopedLockPid,
} from './chromiumLockHygiene.service.js';

export const WWEBJS_HEARTBEAT_INTERVAL_MS = 60_000;
export const WWEBJS_MAX_RECOVERY_RETRIES = 5;
export const WWEBJS_BACKOFF_SCHEDULE_MS = [5_000, 15_000, 45_000, 120_000] as const;

export function computeWwebjsBackoffMs(attempt: number, randomUnit = 0.5): number {
  const safeAttempt = Math.max(1, Math.floor(attempt));
  const idx = Math.min(safeAttempt - 1, WWEBJS_BACKOFF_SCHEDULE_MS.length - 1);
  const baseMs = WWEBJS_BACKOFF_SCHEDULE_MS[idx] ?? 120_000;
  const clampedUnit = Math.min(1, Math.max(0, randomUnit));
  const jitterFactor = 0.85 + clampedUnit * 0.3; // +/-15% jitter
  return Math.round(baseMs * jitterFactor);
}

export function shouldEscalateToNeedsPairing(attemptCount: number): boolean {
  return attemptCount >= WWEBJS_MAX_RECOVERY_RETRIES;
}
