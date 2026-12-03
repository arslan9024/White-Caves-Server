/**
 * Dubai Quiet Hours & DH2 45-Minute Viewing Buffer Policy (AEG-046)
 * - Asia/Dubai (UTC+4) quiet hours: 22:00 - 08:30 daily
 * - Friday prayer window: 12:00 - 14:30
 * - DAMAC Hills 2 viewing buffer: 45 minutes between viewings
 */

export const DH2_VIEWING_BUFFER_MS = 45 * 60 * 1000;

export function getDubaiTimeParts(date: Date): {
  readonly dayOfWeek: number; // 0 = Sun, 5 = Fri
  readonly minutesSinceMidnight: number;
} {
  const dubaiMs = date.getTime() + 4 * 60 * 60 * 1000;
  const d = new Date(dubaiMs);
  return {
    dayOfWeek: d.getUTCDay(),
    minutesSinceMidnight: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
}

export function isDubaiQuietHours(date: Date): { readonly quiet: boolean; readonly reason: string | null } {
  const { dayOfWeek, minutesSinceMidnight } = getDubaiTimeParts(date);

  // 22:00 (1320) to 08:30 (510)
  if (minutesSinceMidnight >= 22 * 60 || minutesSinceMidnight < 8 * 60 + 30) {
    return { quiet: true, reason: 'DUBAI_NIGHT_QUIET_HOURS_22_00_TO_08_30' };
  }

  // Friday (5) 12:00 (720) to 14:30 (870)
  if (dayOfWeek === 5 && minutesSinceMidnight >= 12 * 60 && minutesSinceMidnight < 14 * 60 + 30) {
    return { quiet: true, reason: 'DUBAI_FRIDAY_PRAYER_WINDOW_12_00_TO_14_30' };
  }

  return { quiet: false, reason: null };
}

export function hasViewingBufferConflict(
  requestedStartMs: number,
  existingViewingStartsMs: readonly number[],
  bufferMs = DH2_VIEWING_BUFFER_MS,
): boolean {
  return existingViewingStartsMs.some(existing => Math.abs(requestedStartMs - existing) < bufferMs);
}
