/**
 * dubaiBusinessHoursGuard.ts — Suspend message queues outside Dubai business
 * hours (09:30–19:30 GST / UTC+4).
 *
 * Respectful Outreach Windows:
 * 1. Morning Active Window: 09:30 - 13:00 GST
 * 2. Lunch Break Pause: 13:00 - 14:30 GST (quiet time, zero sends)
 * 3. Afternoon Active Window: 14:30 - 19:30 GST
 * 4. Evening/Dinner & Night Curfew: 19:30 - 09:30 GST (quiet family time, zero sends)
 * 5. Friday Jumu'ah Prayer Pause: 12:00 - 14:30 GST
 */

const GST_OFFSET_HOURS = 4;
const MORNING_START_MINUTES = 9 * 60 + 30;  // 09:30 GST
const LUNCH_START_MINUTES = 13 * 60;         // 13:00 GST
const LUNCH_END_MINUTES = 14 * 60 + 30;      // 14:30 GST
const EVENING_END_MINUTES = 19 * 60 + 30;    // 19:30 GST (Strict Dinner Curfew)
const FRIDAY_PRAYER_START_MINUTES = 12 * 60; // 12:00 GST
const FRIDAY_PRAYER_END_MINUTES = 14 * 60 + 30; // 14:30 GST

/**
 * Get the current time in Dubai (GST = UTC+4).
 */
function getDubaiTime(now?: Date): { hours: number; minutes: number; dayOfWeek: number } {
  const d = now ?? new Date();
  const utcMs = d.getTime() + d.getTimezoneOffset() * 60_000;
  const dubaiMs = utcMs + GST_OFFSET_HOURS * 3_600_000;
  const dubai = new Date(dubaiMs);

  return {
    hours: dubai.getHours(),
    minutes: dubai.getMinutes(),
    dayOfWeek: dubai.getDay(), // 5 = Friday
  };
}

/**
 * Check if the current time falls within the Friday Jumu'ah prayer pause (12:00–14:30 GST).
 */
export function isFridayPrayerPause(now?: Date): boolean {
  const { hours, minutes, dayOfWeek } = getDubaiTime(now);
  if (dayOfWeek !== 5) return false;
  const currentMinutes = hours * 60 + minutes;
  return currentMinutes >= FRIDAY_PRAYER_START_MINUTES && currentMinutes < FRIDAY_PRAYER_END_MINUTES;
}

/**
 * Check if the current time falls within Dubai business hours (09:30–19:30 GST),
 * excluding Friday prayer (12:00–14:30) and daily quiet lunch hours (13:00–14:30 GST).
 */
export function isDubaiBusinessHours(now?: Date): boolean {
  if (isFridayPrayerPause(now)) return false;
  const { hours, minutes } = getDubaiTime(now);
  const currentMinutes = hours * 60 + minutes;

  // Lunch quiet window: 13:00 to 14:30 GST
  if (currentMinutes >= LUNCH_START_MINUTES && currentMinutes < LUNCH_END_MINUTES) {
    return false;
  }

  // Active morning (09:30 - 13:00) or afternoon (14:30 - 19:30)
  return currentMinutes >= MORNING_START_MINUTES && currentMinutes < EVENING_END_MINUTES;
}

/**
 * Milliseconds until the next respectful business hours window opens.
 * Returns 0 if currently within an allowed sending window.
 */
function msUntilNextWindow(now?: Date): number {
  if (isDubaiBusinessHours(now)) return 0;

  const { hours, minutes } = getDubaiTime(now);
  const currentMinutes = hours * 60 + minutes;

  if (isFridayPrayerPause(now)) {
    return (FRIDAY_PRAYER_END_MINUTES - currentMinutes) * 60_000;
  }

  // During lunch break
  if (currentMinutes >= LUNCH_START_MINUTES && currentMinutes < LUNCH_END_MINUTES) {
    return (LUNCH_END_MINUTES - currentMinutes) * 60_000;
  }

  // Before morning start
  if (currentMinutes < MORNING_START_MINUTES) {
    return (MORNING_START_MINUTES - currentMinutes) * 60_000;
  }

  // After evening end (next morning)
  return ((24 * 60 - currentMinutes) + MORNING_START_MINUTES) * 60_000;
}

export interface QueueGuardResult {
  allowed: boolean;
  waitMs: number;
  reason: string;
}

/**
 * Business hours queue guard with auto-resume capability.
 */
export class DubaiBusinessHoursGuard {
  private paused = false;

  /** Check if sending is currently allowed. */
  check(now?: Date): QueueGuardResult {
    const allowed = isDubaiBusinessHours(now);
    const waitMs = msUntilNextWindow(now);

    return {
      allowed,
      waitMs,
      reason: allowed
        ? 'Within Dubai business hours (08:30–21:00 GST)'
        : `Outside business hours. Next window in ${Math.ceil(waitMs / 60_000)} min.`,
    };
  }

  /**
   * Wait until Dubai business hours before executing a function.
   * If already within business hours, executes immediately.
   */
  async waitAndExecute<T>(fn: () => T | Promise<T>, now?: Date): Promise<T> {
    const { waitMs } = this.check(now);
    if (waitMs > 0) {
      this.paused = true;
      await new Promise<void>((resolve) => setTimeout(resolve, waitMs));
      this.paused = false;
    }
    return fn();
  }

  /** Whether the guard is currently paused waiting for business hours. */
  isPaused(): boolean {
    return this.paused;
  }
}
