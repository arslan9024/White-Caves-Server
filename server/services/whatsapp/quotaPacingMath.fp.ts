/**
 * quotaPacingMath.fp.ts — Pure Functional Quota-Spread Pacing (AEG-042 / AEG-046)
 *
 * Computes dynamic inter-message delays across the 09:30–19:30 Asia/Dubai (GST, UTC+4)
 * curfew window based on each SIM's remaining daily quota, probation multiplier,
 * and bounded anti-ban jitter.
 */

const GST_OFFSET_MS = 4 * 60 * 60 * 1000;
const DEFAULT_MIN_FLOOR_MS = 60_000;
const DEFAULT_JITTER_RATIO = 0.15;

export interface DynamicQuotaDelayParams {
  nowMs: number;
  curfewEndHourGst: number;
  curfewEndMinuteGst: number;
  dailyQuota: number;
  sentToday: number;
  probationMultiplier?: number;
  jitterRatio?: number;
  minFloorMs?: number;
  randomFn?: () => number;
}

export interface DynamicQuotaDelayResult {
  baseDelayMs: number;
  jitteredDelayMs: number;
  remainingWindowMs: number;
  remainingQuota: number;
}

/**
 * Computes remaining milliseconds from `nowMs` (converted to Asia/Dubai UTC+4)
 * until the specified GST curfew end time on the same GST calendar day.
 */
export function computeRemainingGstWindowMs(
  nowMs: number,
  curfewEndHourGst: number,
  curfewEndMinuteGst: number,
): number {
  const gstNow = new Date(nowMs + GST_OFFSET_MS);
  const gstEnd = new Date(gstNow.getTime());
  gstEnd.setUTCHours(curfewEndHourGst, curfewEndMinuteGst, 0, 0);
  return Math.max(0, gstEnd.getTime() - gstNow.getTime());
}

/**
 * Computes dynamic quota-spread delay with bounded random jitter,
 * clamped so it never drops below `minFloorMs` (default 60,000 ms).
 */
export function computeDynamicQuotaDelayMs(
  params: DynamicQuotaDelayParams,
): DynamicQuotaDelayResult {
  const floorMs = params.minFloorMs ?? DEFAULT_MIN_FLOOR_MS;
  const multiplier = params.probationMultiplier ?? 1;
  const jitterRatio = Math.max(0, params.jitterRatio ?? DEFAULT_JITTER_RATIO);
  const randomFn = params.randomFn ?? Math.random;

  const remainingWindowMs = computeRemainingGstWindowMs(
    params.nowMs,
    params.curfewEndHourGst,
    params.curfewEndMinuteGst,
  );
  const remainingQuota = Math.max(1, params.dailyQuota - params.sentToday);

  const rawBaseDelayMs = Math.floor(remainingWindowMs / remainingQuota) * multiplier;
  const baseDelayMs = Math.max(floorMs, rawBaseDelayMs);

  const rand = Math.min(1, Math.max(0, randomFn()));
  const jitterFactor = 1 + (rand * 2 - 1) * jitterRatio;
  const jitteredDelayMs = Math.max(floorMs, Math.round(baseDelayMs * jitterFactor));

  return {
    baseDelayMs,
    jitteredDelayMs,
    remainingWindowMs,
    remainingQuota,
  };
}
