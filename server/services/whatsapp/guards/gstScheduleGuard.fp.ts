import {
  isSovereignMasterPhone,
  resolveSimSlotIndex,
} from '../fleet/fleetCanonicalIndex.fp.js';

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
export function getGstHour(date: Date): number {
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
  date: Date,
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
 * Enforces alternating hour shift for secondary SIMs (slotIndex > 0, resolved via findIndex(phoneDigits))
 * so even/odd slots alternate active hours, reducing simultaneous fleet footprint.
 */
export function evaluateAlternatingHourShift(
  slotIndex: number,
  gstHour: number
): boolean {
  if (slotIndex <= 0) return true; // Master SIM (index 0) always on-shift
  return slotIndex % 2 === gstHour % 2;
}

/**
 * Evaluates alternating hour shift directly from the canonical ordered account list via findIndex(phoneDigits).
 * Only treats Primary Master (`isSovereignMasterPhone`) as slot 0; if Master is absent from `orderedAccounts`,
 * secondary slots shift to 1-based indices so the first secondary SIM is never treated as Master.
 */
export function evaluateAlternatingHourShiftByPhone(
  orderedAccounts: readonly { readonly phoneDigits: string }[],
  phoneDigits: string,
  gstHour: number
): boolean {
  if (isSovereignMasterPhone(phoneDigits)) {
    return true;
  }
  const rawIndex = resolveSimSlotIndex(orderedAccounts, phoneDigits);
  if (rawIndex < 0) {
    return false;
  }
  const hasMaster = orderedAccounts.some((acc) => isSovereignMasterPhone(acc.phoneDigits));
  const effectiveSlotIndex = hasMaster ? rawIndex : rawIndex + 1;
  return evaluateAlternatingHourShift(effectiveSlotIndex, gstHour);
}

/**
 * Applies ±20% jitter to a base delay (e.g. DEFAULT_STAGGER_DELAY_MS).
 */
export function applyJitter20Percent(
  baseMs: number,
  randomFactor = 0.5
): number {
  const multiplier = 0.8 + randomFactor * 0.4;
  return Math.round(baseMs * multiplier);
}
