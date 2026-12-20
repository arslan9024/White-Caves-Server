/**
 * masterScheduleDrain.fp.ts — Pure functional helpers for FIFO off-hours
 * queue drain pacing, transition detection, and AEG-043-P privacy masking.
 * AEG-042 (<350 lines) | AEG-046 (pure FP) | AEG-043-P (masked logs)
 */

export const DEFAULT_DRAIN_MIN_SPACING_MS = 4_000;
export const DEFAULT_DRAIN_MAX_SPACING_MS = 12_000;

export function computeDrainSpacingMs(
  randomFn: () => number = () => (Date.now() % 1000) / 1000,
  minMs: number = DEFAULT_DRAIN_MIN_SPACING_MS,
  maxMs: number = DEFAULT_DRAIN_MAX_SPACING_MS,
): number {
  const safeMin = Math.max(0, Math.floor(minMs));
  const safeMax = Math.max(safeMin, Math.floor(maxMs));
  const clamped = Math.min(0.999999, Math.max(0, randomFn()));
  return safeMin + Math.floor(clamped * (safeMax - safeMin + 1));
}

export function shouldTriggerDrainOnTransition(
  wasWorkAllowed: boolean | null,
  isWorkAllowed: boolean,
  queuedCount: number,
  isDraining: boolean,
): boolean {
  if (isDraining || queuedCount <= 0 || !isWorkAllowed) {
    return false;
  }
  // Trigger on transition from off-hours (false -> true) or on startup (null -> true)
  return wasWorkAllowed === false || wasWorkAllowed === null;
}

export function canContinueDrain(
  isWorkAllowed: boolean,
  isClientConnected: boolean,
): boolean {
  return isWorkAllowed && isClientConnected;
}

export function maskDrainEventForLog(maskedFrom: string, receivedAt: string): string {
  return `[OffHoursDrain] maskedFrom=${maskedFrom} receivedAt=${receivedAt}`;
}
