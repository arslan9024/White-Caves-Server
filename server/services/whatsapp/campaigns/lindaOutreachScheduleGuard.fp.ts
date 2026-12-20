/**
 * lindaOutreachScheduleGuard.fp.ts
 * Pure FP module (AEG-046) enforcing Asia/Dubai (GST, UTC+4) operating windows:
 *   - 08:00–20:00 active outreach
 *   - 13:30–15:00 midday break
 *   - 23:00–07:30 night rest (and 20:00–08:00 off-hours)
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

export interface ScheduleGuardDecision {
  allowed: boolean;
  reason: string;
  nextWindowIso: string;
}

const DUBAI_OFFSET_MS = 4 * 60 * 60 * 1000;

function toDubaiMinutes(date: Date): {
  year: number;
  month: number;
  day: number;
  minutesOfDay: number;
} {
  const dubai = new Date(date.getTime() + DUBAI_OFFSET_MS);
  return {
    year: dubai.getUTCFullYear(),
    month: dubai.getUTCMonth(),
    day: dubai.getUTCDate(),
    minutesOfDay: dubai.getUTCHours() * 60 + dubai.getUTCMinutes(),
  };
}

function buildDubaiIso(year: number, month: number, day: number, hour: number, minute: number): string {
  const utcMs = Date.UTC(year, month, day, hour, minute, 0, 0) - DUBAI_OFFSET_MS;
  return new Date(utcMs).toISOString();
}

/**
 * Evaluates whether outbound WhatsApp outreach is permitted at `now` in Asia/Dubai (GST).
 */
export function evaluateLindaOutreachSchedule(now: Date = new Date(Date.now())): ScheduleGuardDecision {
  const { year, month, day, minutesOfDay } = toDubaiMinutes(now);

  const NIGHT_REST_START = 23 * 60; // 23:00
  const NIGHT_REST_END = 7 * 60 + 30; // 07:30
  const ACTIVE_START = 8 * 60; // 08:00
  const MIDDAY_BREAK_START = 13 * 60 + 30; // 13:30
  const MIDDAY_BREAK_END = 15 * 60; // 15:00
  const ACTIVE_END = 20 * 60; // 20:00

  if (minutesOfDay >= NIGHT_REST_START || minutesOfDay < NIGHT_REST_END) {
    const nextDay = minutesOfDay >= NIGHT_REST_START ? day + 1 : day;
    return {
      allowed: false,
      reason: 'Night rest window (23:00–07:30 GST)',
      nextWindowIso: buildDubaiIso(year, month, nextDay, 8, 0),
    };
  }

  if (minutesOfDay < ACTIVE_START) {
    return {
      allowed: false,
      reason: 'Pre-opening quiet window (07:30–08:00 GST)',
      nextWindowIso: buildDubaiIso(year, month, day, 8, 0),
    };
  }

  if (minutesOfDay >= MIDDAY_BREAK_START && minutesOfDay < MIDDAY_BREAK_END) {
    return {
      allowed: false,
      reason: 'Midday break window (13:30–15:00 GST)',
      nextWindowIso: buildDubaiIso(year, month, day, 15, 0),
    };
  }

  if (minutesOfDay >= ACTIVE_END) {
    return {
      allowed: false,
      reason: 'After-hours quiet window (20:00–23:00 GST)',
      nextWindowIso: buildDubaiIso(year, month, day + 1, 8, 0),
    };
  }

  return {
    allowed: true,
    reason: 'Active outreach window (08:00–20:00 GST)',
    nextWindowIso: now.toISOString(),
  };
}
