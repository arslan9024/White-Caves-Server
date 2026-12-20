// server/services/whatsapp/dubaiQuietHours.fp.ts
// Pure FP Asia/Dubai quiet-hours guard for outbound WhatsApp campaign workers.

export interface QuietHoursCheckResult {
  blocked: boolean;
  reason?: 'NIGHT_QUIET_HOURS' | 'FRIDAY_PRAYER_WINDOW';
  dubaiHour: number;
  dubaiMinute: number;
  dubaiDayOfWeek: number; // 0 = Sun ... 5 = Fri ... 6 = Sat
}

const DUBAI_OFFSET_MS = 4 * 60 * 60 * 1000;

/**
 * Evaluates whether `now` falls inside UAE outbound quiet hours (Asia/Dubai, UTC+4):
 * - Daily night window: 22:00 – 08:29
 * - Friday prayer window: 12:00 – 14:29
 */
export function checkDubaiQuietHours(now: Date = new Date(Date.now())): QuietHoursCheckResult {
  const dubaiMs = now.getTime() + DUBAI_OFFSET_MS;
  const dubai = new Date(dubaiMs);

  const dubaiHour = dubai.getUTCHours();
  const dubaiMinute = dubai.getUTCMinutes();
  const dubaiDayOfWeek = dubai.getUTCDay();
  const totalMinutes = dubaiHour * 60 + dubaiMinute;

  // 22:00 (1320) to 23:59, or 00:00 to 08:29 (509)
  if (totalMinutes >= 22 * 60 || totalMinutes < 8 * 60 + 30) {
    return {
      blocked: true,
      reason: 'NIGHT_QUIET_HOURS',
      dubaiHour,
      dubaiMinute,
      dubaiDayOfWeek,
    };
  }

  // Friday (5) 12:00 (720) to 14:29 (869)
  if (dubaiDayOfWeek === 5 && totalMinutes >= 12 * 60 && totalMinutes < 14 * 60 + 30) {
    return {
      blocked: true,
      reason: 'FRIDAY_PRAYER_WINDOW',
      dubaiHour,
      dubaiMinute,
      dubaiDayOfWeek,
    };
  }

  return {
    blocked: false,
    dubaiHour,
    dubaiMinute,
    dubaiDayOfWeek,
  };
}
