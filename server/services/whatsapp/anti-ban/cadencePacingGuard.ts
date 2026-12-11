import { gaussianDelay } from './gaussianJitterScheduler.js';

export const DEFAULT_MIN_GAP_MS = 110_000;
export const DEFAULT_MAX_GAP_MS = 240_000;
export const DEFAULT_SIM_COOLDOWN_MS = 120_000;
export const DEFAULT_MICRO_BREAK_EVERY = 5;
export const DEFAULT_MICRO_BREAK_MIN_MS = 180_000;
export const DEFAULT_MICRO_BREAK_MAX_MS = 360_000;

export interface CadenceGapOptions {
  consecutiveSent?: number;
  microBreakEvery?: number;
  microBreakMinMs?: number;
  microBreakMaxMs?: number;
  minGapMs?: number;
  maxGapMs?: number;
}

export interface CadenceGapResult {
  delayMs: number;
  isMicroBreak: boolean;
}

/**
 * Compute randomized inter-message gap with periodic micro-break pauses
 * after N consecutive outbound messages.
 */
export function computeCadenceGapMs(options: CadenceGapOptions = {}): CadenceGapResult {
  const minGap = options.minGapMs ?? DEFAULT_MIN_GAP_MS;
  const maxGap = options.maxGapMs ?? DEFAULT_MAX_GAP_MS;
  const baseGap = Math.min(maxGap, Math.max(minGap, gaussianDelay(150_000, 30_000)));

  const consecutive = options.consecutiveSent ?? 0;
  const breakEvery = options.microBreakEvery ?? DEFAULT_MICRO_BREAK_EVERY;
  const isMicroBreak = consecutive > 0 && breakEvery > 0 && consecutive % breakEvery === 0;

  if (!isMicroBreak) {
    return { delayMs: baseGap, isMicroBreak: false };
  }

  const breakMin = options.microBreakMinMs ?? DEFAULT_MICRO_BREAK_MIN_MS;
  const breakMax = options.microBreakMaxMs ?? DEFAULT_MICRO_BREAK_MAX_MS;
  const microBreakMs = Math.round(breakMin + Math.random() * (breakMax - breakMin));
  return { delayMs: baseGap + microBreakMs, isMicroBreak: true };
}

/**
 * Compute remaining cooldown (ms) for a specific SIM before it can send again.
 */
export function computeSimRemainingCooldownMs(
  lastSentAtMs: number | undefined,
  minSimGapMs: number = DEFAULT_SIM_COOLDOWN_MS,
  nowMs: number = Date.now(),
): number {
  if (!lastSentAtMs) return 0;
  const elapsed = nowMs - lastSentAtMs;
  return elapsed >= minSimGapMs ? 0 : minSimGapMs - elapsed;
}
