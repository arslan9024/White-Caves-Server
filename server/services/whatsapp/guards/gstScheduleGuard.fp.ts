/**
 * Pure FP helpers for Asia/Dubai (GST) schedule guards, alternating hour shifts,
 * and ±20% jitter calculations.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP)
 */

export const GST_TIMEZONE = 'Asia/Dubai';
export const DEFAULT_STAGGER_DELAY_MS = 2500;

export interface GstScheduleDecision {
  readonly gstHour: number;
  readonly isAllowed: boolean;
  readonly reason: string;
}

/**
 * Extracts the current hour (0-23) in Asia/Dubai (GST) timezone.
 */
export function getGstHour(date: Date = new Date()): number {
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone: GST_TIMEZONE,
    hour: 'numeric',
    hour12: false,
  }).format(date);
  const parsed = Number(formatted);
  return parsed === 24 ? 0 : parsed;
}

/**
 * Evaluates whether outbound/boot activity is allowed in Asia/Dubai (GST) window [startHour, endHour).
 */
export function evaluateGstScheduleGuard(
  date: Date = new Date(),
  startHour = 8,
  endHour = 22
): GstScheduleDecision {
  const gstHour = getGstHour(date);
  const isAllowed = gstHour >= startHour && gstHour < endHour;
  return {
    gstHour,
    isAllowed,
    reason: isAllowed ? 'WITHIN_GST_WINDOW' : `OUTSIDE_GST_WINDOW (${gstHour}:00 GST)`,
  };
}

/**
 * Enforces alternating hour shift for secondary SIMs (simIndex > 0) so even/odd SIMs
 * alternate active hours, reducing simultaneous fleet footprint.
 */
export function evaluateAlternatingHourShift(
  simIndex: number,
  gstHour: number
): boolean {
  if (simIndex === 0) return true; // Master SIM always on-shift
  return simIndex % 2 === gstHour % 2;
}

/**
 * Applies ±20% jitter to a base delay (e.g. DEFAULT_STAGGER_DELAY_MS).
 */
export function applyJitter20Percent(
  baseMs: number,
  randomFactor = Math.random()
): number {
  const multiplier = 0.8 + randomFactor * 0.4;
  return Math.round(baseMs * multiplier);
}
