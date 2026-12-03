/**
 * dubaiBusinessHoursGuard.ts — Suspend message queues outside Dubai business hours.
 *
 * 3 Respectful Daytime Sending Windows (GST / UTC+4):
 *   1. MORNING WINDOW:    09:30 - 12:45 GST
 *      [Lunch Pause:      12:45 - 14:15 GST (zero sends)]
 *   2. AFTERNOON WINDOW:  14:15 - 17:30 GST
 *      [Evening Tea Pause: 17:30 - 18:15 GST (zero sends)]
 *   3. EARLY EVENING:     18:15 - 20:30 GST
 *      [Dinner & Night:   20:30 - 09:30 GST (strict curfew, zero sends)]
 *   4. Friday Prayer:     12:00 - 14:30 GST (Friday Jumu'ah pause)
 */

const GST_OFFSET_HOURS = 4;
const MORNING_START_MINUTES = 9 * 60 + 30;   // 09:30 GST
const MORNING_END_MINUTES = 12 * 60 + 45;    // 12:45 GST
const AFTERNOON_START_MINUTES = 14 * 60 + 15; // 14:15 GST
const AFTERNOON_END_MINUTES = 17 * 60 + 30;  // 17:30 GST
const EVENING_START_MINUTES = 18 * 60 + 15;  // 18:15 GST
const EVENING_END_MINUTES = 20 * 60 + 30;    // 20:30 GST (Strict Dinner Curfew)
const FRIDAY_PRAYER_START_MINUTES = 12 * 60; // 12:00 GST
const FRIDAY_PRAYER_END_MINUTES = 14 * 60 + 30; // 14:30 GST

export interface CampaignEtaEstimate {
  pendingCount: number;
  dailyCapacity: number;
  remainingDays: number;
  estimatedCompletionDate: string;
}

/**
 * Calculates campaign ETA for pending owner count based on active fleet capacity.
 */
export function calculateCampaignEta(
  pendingCount: number,
  dailyCapacity: number,
  startDate = new Date()
): CampaignEtaEstimate {
  const cap = Math.max(1, dailyCapacity);
  const remainingDays = Math.ceil(pendingCount / cap);
  const completionDate = new Date(startDate);
  completionDate.setDate(completionDate.getDate() + remainingDays);

  return {
    pendingCount,
    dailyCapacity: cap,
    remainingDays,
    estimatedCompletionDate: completionDate.toISOString().slice(0, 10),
  };
}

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
 * Check if the current time falls within one of the 3 respectful daytime sending windows:
 *   - Morning:   09:30 - 12:45 GST
 *   - Afternoon: 14:15 - 17:30 GST
 *   - Evening:   18:15 - 20:30 GST
 */
export function isDubaiBusinessHours(now?: Date): boolean {
  if (isFridayPrayerPause(now)) return false;
  const { hours, minutes } = getDubaiTime(now);
  const currentMinutes = hours * 60 + minutes;

  const inMorning = currentMinutes >= MORNING_START_MINUTES && currentMinutes < MORNING_END_MINUTES;
  const inAfternoon = currentMinutes >= AFTERNOON_START_MINUTES && currentMinutes < AFTERNOON_END_MINUTES;
  const inEvening = currentMinutes >= EVENING_START_MINUTES && currentMinutes < EVENING_END_MINUTES;

  return inMorning || inAfternoon || inEvening;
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

  // Before Morning Window
  if (currentMinutes < MORNING_START_MINUTES) {
    return (MORNING_START_MINUTES - currentMinutes) * 60_000;
  }
  // During Lunch Break (12:45 - 14:15)
  if (currentMinutes >= MORNING_END_MINUTES && currentMinutes < AFTERNOON_START_MINUTES) {
    return (AFTERNOON_START_MINUTES - currentMinutes) * 60_000;
  }
  // During Evening Tea Pause (17:30 - 18:15)
  if (currentMinutes >= AFTERNOON_END_MINUTES && currentMinutes < EVENING_START_MINUTES) {
    return (EVENING_START_MINUTES - currentMinutes) * 60_000;
  }
  // After Evening End (Next Morning 09:30)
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
      await new Promise<void>((resolve: any) => setTimeout(resolve, waitMs));
      this.paused = false;
    }
    return fn();
  }

  /** Whether the guard is currently paused waiting for business hours. */
  isPaused(): boolean {
    return this.paused;
  }
}
