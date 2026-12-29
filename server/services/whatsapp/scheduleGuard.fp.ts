/**
 * scheduleGuard.fp.ts — Pure FP minute-level Asia/Dubai (GST, UTC+4) schedule guard.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP)
 */

export interface ScheduleGuardResult {
  readonly allowed: boolean;
  readonly reason: string;
  readonly nextOpenIso: string;
  readonly sleepMs: number;
}

const GST_OFFSET_MS = 4 * 60 * 60 * 1000;
const ACTIVE_START_MIN = 8 * 60; // 08:00 GST
const ACTIVE_END_MIN = 20 * 60; // 20:00 GST
const DAY_BREAK_START_MIN = 13 * 60 + 30; // 13:30 GST
const DAY_BREAK_END_MIN = 15 * 60; // 15:00 GST

const GST_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Dubai',
  hour12: false,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function getDubaiTimeParts(nowMs: number): { minuteOfDay: number; secOffsetMs: number } {
  const parts = GST_FORMATTER.formatToParts(new Date(nowMs));
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  const second = Number(parts.find((p) => p.type === 'second')?.value ?? 0);
  return {
    minuteOfDay: hour * 60 + minute,
    secOffsetMs: second * 1000 + (nowMs % 1000),
  };
}

export function evaluateGstScheduleGuard(
  nowMs: number = Date.now(),
  enableDayBreak = false
): ScheduleGuardResult {
  const { minuteOfDay, secOffsetMs } = getDubaiTimeParts(nowMs);

  if (enableDayBreak && minuteOfDay >= DAY_BREAK_START_MIN && minuteOfDay < DAY_BREAK_END_MIN) {
    const sleepMs = Math.max(1_000, (DAY_BREAK_END_MIN - minuteOfDay) * 60_000 - secOffsetMs);
    return {
      allowed: false,
      reason: 'Day break rest window (13:30–15:00 GST)',
      nextOpenIso: new Date(nowMs + sleepMs).toISOString(),
      sleepMs,
    };
  }

  if (minuteOfDay < ACTIVE_START_MIN) {
    const sleepMs = Math.max(1_000, (ACTIVE_START_MIN - minuteOfDay) * 60_000 - secOffsetMs);
    return {
      allowed: false,
      reason: 'Outside active GST window (08:00–20:00 GST)',
      nextOpenIso: new Date(nowMs + sleepMs).toISOString(),
      sleepMs,
    };
  }

  if (minuteOfDay >= ACTIVE_END_MIN) {
    const minutesUntilNextOpen = 24 * 60 - minuteOfDay + ACTIVE_START_MIN;
    const sleepMs = Math.max(1_000, minutesUntilNextOpen * 60_000 - secOffsetMs);
    return {
      allowed: false,
      reason: 'Outside active GST window (08:00–20:00 GST)',
      nextOpenIso: new Date(nowMs + sleepMs).toISOString(),
      sleepMs,
    };
  }

  return {
    allowed: true,
    reason: 'Active GST duty window (08:00–20:00 GST)',
    nextOpenIso: new Date(nowMs).toISOString(),
    sleepMs: 0,
  };
}

/**
 * Pure alternating-hour shift guard so secondary SIMs run in staggered shifts
 * to bound Chromium RAM usage, while Master (slotIndex 0) stays always active.
 */
export function evaluateAlternatingHourShift(
  slotIndex: number,
  nowMs: number = Date.now(),
  totalShifts = 2,
): { readonly allowed: boolean; readonly shiftIndex: number; readonly activeShift: number; readonly reason: string } {
  if (slotIndex <= 0 || totalShifts <= 1) {
    return { allowed: true, shiftIndex: 0, activeShift: 0, reason: 'Primary Master SIM always active' };
  }
  const gstHour = new Date(nowMs + GST_OFFSET_MS).getUTCHours();
  const shiftIndex = (slotIndex - 1) % totalShifts;
  const activeShift = gstHour % totalShifts;
  const allowed = shiftIndex === activeShift;
  return {
    allowed,
    shiftIndex,
    activeShift,
    reason: allowed
      ? `Active alternating shift ${shiftIndex + 1}/${totalShifts} (GST hour ${gstHour})`
      : `Off-shift ${shiftIndex + 1}/${totalShifts} (active: ${activeShift + 1}, GST hour ${gstHour})`,
  };
}
