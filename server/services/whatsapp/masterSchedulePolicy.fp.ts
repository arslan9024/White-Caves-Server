/**
 * masterSchedulePolicy.fp.ts — Pure functional 08:00–20:00 GST (Asia/Dubai)
 * working-hours & scheduled rest-window policy for `session-master`.
 * AEG-042 (<350 lines) | AEG-046 (pure FP) | AEG-001 (strict TypeScript)
 */

export type MasterScheduleState =
  | 'ACTIVE_WORK'
  | 'DAY_BREAK'
  | 'JUMMAH_BREAK'
  | 'NIGHT_REST'
  | 'MANUAL_OVERRIDE';

export interface MasterScheduleConfig {
  readonly workStartMinutes: number; // 08:00 -> 480
  readonly workEndMinutes: number; // 20:00 -> 1200
  readonly dayBreakStartMinutes: number; // 13:00 -> 780
  readonly dayBreakEndMinutes: number; // 14:00 -> 840
  readonly jummahStartMinutes: number; // 12:30 -> 750
  readonly jummahEndMinutes: number; // 14:30 -> 870
  readonly warmUpMinMs: number; // 30_000
  readonly warmUpMaxMs: number; // 120_000
  readonly manualOverride?: 'ACTIVE_WORK' | 'OFF_DUTY' | null;
}

export interface MasterScheduleEvaluation {
  readonly scheduleState: MasterScheduleState;
  readonly isWorkAllowed: boolean;
  readonly nextTransitionAtGst: string;
  readonly nextTransitionInMs: number;
  readonly reason: string;
  readonly gstClockLabel: string;
  readonly isFriday: boolean;
}

const GST_OFFSET_MS = 4 * 60 * 60 * 1000;
const MINUTES_PER_DAY = 24 * 60;
const FRIDAY_DAY_INDEX = 5;

export const DEFAULT_MASTER_SCHEDULE_CONFIG: MasterScheduleConfig = {
  workStartMinutes: 8 * 60,
  workEndMinutes: 20 * 60,
  dayBreakStartMinutes: 13 * 60,
  dayBreakEndMinutes: 14 * 60,
  jummahStartMinutes: 12 * 60 + 30,
  jummahEndMinutes: 14 * 60 + 30,
  warmUpMinMs: 30_000,
  warmUpMaxMs: 120_000,
  manualOverride: null,
};

function parseHhMmToMinutes(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(raw.trim());
  if (!match) return fallback;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function loadMasterScheduleConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): MasterScheduleConfig {
  const overrideRaw = (env.MASTER_SCHEDULE_OVERRIDE ?? '').trim().toUpperCase();
  const manualOverride =
    overrideRaw === 'ACTIVE_WORK'
      ? 'ACTIVE_WORK'
      : overrideRaw === 'OFF_DUTY'
        ? 'OFF_DUTY'
        : null;

  return {
    workStartMinutes: parseHhMmToMinutes(env.MASTER_WORK_START_GST, DEFAULT_MASTER_SCHEDULE_CONFIG.workStartMinutes),
    workEndMinutes: parseHhMmToMinutes(env.MASTER_WORK_END_GST, DEFAULT_MASTER_SCHEDULE_CONFIG.workEndMinutes),
    dayBreakStartMinutes: parseHhMmToMinutes(env.MASTER_DAY_BREAK_START_GST, DEFAULT_MASTER_SCHEDULE_CONFIG.dayBreakStartMinutes),
    dayBreakEndMinutes: parseHhMmToMinutes(env.MASTER_DAY_BREAK_END_GST, DEFAULT_MASTER_SCHEDULE_CONFIG.dayBreakEndMinutes),
    jummahStartMinutes: parseHhMmToMinutes(env.MASTER_JUMMAH_START_GST, DEFAULT_MASTER_SCHEDULE_CONFIG.jummahStartMinutes),
    jummahEndMinutes: parseHhMmToMinutes(env.MASTER_JUMMAH_END_GST, DEFAULT_MASTER_SCHEDULE_CONFIG.jummahEndMinutes),
    warmUpMinMs: DEFAULT_MASTER_SCHEDULE_CONFIG.warmUpMinMs,
    warmUpMaxMs: DEFAULT_MASTER_SCHEDULE_CONFIG.warmUpMaxMs,
    manualOverride,
  };
}

function toGstWallClock(nowMs: number): {
  year: number;
  month: number;
  day: number;
  dayOfWeek: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalMinutes: number;
} {
  const gst = new Date(nowMs + GST_OFFSET_MS);
  const hours = gst.getUTCHours();
  const minutes = gst.getUTCMinutes();
  return {
    year: gst.getUTCFullYear(),
    month: gst.getUTCMonth() + 1,
    day: gst.getUTCDate(),
    dayOfWeek: gst.getUTCDay(),
    hours,
    minutes,
    seconds: gst.getUTCSeconds(),
    totalMinutes: hours * 60 + minutes,
  };
}

function formatGstIso(utcMs: number): string {
  const d = new Date(utcMs + GST_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+04:00`;
}

function gstDayStartUtcMs(nowMs: number): number {
  const gst = new Date(nowMs + GST_OFFSET_MS);
  const midnightGstAsUtc = Date.UTC(gst.getUTCFullYear(), gst.getUTCMonth(), gst.getUTCDate(), 0, 0, 0, 0);
  return midnightGstAsUtc - GST_OFFSET_MS;
}

export function evaluateMasterSchedule(
  nowMs: number = Date.now(),
  config: MasterScheduleConfig = DEFAULT_MASTER_SCHEDULE_CONFIG,
): MasterScheduleEvaluation {
  const clock = toGstWallClock(nowMs);
  const isFriday = clock.dayOfWeek === FRIDAY_DAY_INDEX;
  const pad = (n: number) => String(n).padStart(2, '0');
  const gstClockLabel = `${pad(clock.hours)}:${pad(clock.minutes)} GST`;
  const dayStartUtc = gstDayStartUtcMs(nowMs);

  if (config.manualOverride === 'ACTIVE_WORK') {
    return {
      scheduleState: 'MANUAL_OVERRIDE',
      isWorkAllowed: true,
      nextTransitionAtGst: formatGstIso(dayStartUtc + config.workEndMinutes * 60_000),
      nextTransitionInMs: Math.max(0, dayStartUtc + config.workEndMinutes * 60_000 - nowMs),
      reason: 'Manual override ACTIVE_WORK enabled',
      gstClockLabel,
      isFriday,
    };
  }

  if (config.manualOverride === 'OFF_DUTY') {
    return {
      scheduleState: 'MANUAL_OVERRIDE',
      isWorkAllowed: false,
      nextTransitionAtGst: formatGstIso(dayStartUtc + (MINUTES_PER_DAY + config.workStartMinutes) * 60_000),
      nextTransitionInMs: Math.max(0, dayStartUtc + (MINUTES_PER_DAY + config.workStartMinutes) * 60_000 - nowMs),
      reason: 'Manual override OFF_DUTY enabled',
      gstClockLabel,
      isFriday,
    };
  }

  const m = clock.totalMinutes;

  // Night rest: < 08:00 or >= 20:00
  if (m < config.workStartMinutes || m >= config.workEndMinutes) {
    const nextStartMinutes = m < config.workStartMinutes ? config.workStartMinutes : MINUTES_PER_DAY + config.workStartMinutes;
    const nextUtc = dayStartUtc + nextStartMinutes * 60_000;
    return {
      scheduleState: 'NIGHT_REST',
      isWorkAllowed: false,
      nextTransitionAtGst: formatGstIso(nextUtc),
      nextTransitionInMs: Math.max(0, nextUtc - nowMs),
      reason: 'Overnight rest window (20:00–08:00 GST)',
      gstClockLabel,
      isFriday,
    };
  }

  // Friday Jummah break: 12:30–14:30
  if (isFriday && m >= config.jummahStartMinutes && m < config.jummahEndMinutes) {
    const nextUtc = dayStartUtc + config.jummahEndMinutes * 60_000;
    return {
      scheduleState: 'JUMMAH_BREAK',
      isWorkAllowed: false,
      nextTransitionAtGst: formatGstIso(nextUtc),
      nextTransitionInMs: Math.max(0, nextUtc - nowMs),
      reason: 'Friday Jummah prayer window (12:30–14:30 GST)',
      gstClockLabel,
      isFriday,
    };
  }

  // Daily midday/Dhuhr break (Sat–Thu): 13:00–14:00
  if (!isFriday && m >= config.dayBreakStartMinutes && m < config.dayBreakEndMinutes) {
    const nextUtc = dayStartUtc + config.dayBreakEndMinutes * 60_000;
    return {
      scheduleState: 'DAY_BREAK',
      isWorkAllowed: false,
      nextTransitionAtGst: formatGstIso(nextUtc),
      nextTransitionInMs: Math.max(0, nextUtc - nowMs),
      reason: 'Daily midday/Dhuhr break (13:00–14:00 GST)',
      gstClockLabel,
      isFriday,
    };
  }

  // Active work: determine next transition (break or night rest)
  const breakStart = isFriday ? config.jummahStartMinutes : config.dayBreakStartMinutes;
  const nextMinutes = m < breakStart ? breakStart : config.workEndMinutes;
  const nextUtc = dayStartUtc + nextMinutes * 60_000;

  return {
    scheduleState: 'ACTIVE_WORK',
    isWorkAllowed: true,
    nextTransitionAtGst: formatGstIso(nextUtc),
    nextTransitionInMs: Math.max(0, nextUtc - nowMs),
    reason: 'Active duty hours (08:00–20:00 GST)',
    gstClockLabel,
    isFriday,
  };
}

/**
 * Computes a randomized human-like warm-up delay (30s–120s) when transitioning
 * from a rest window back into ACTIVE_WORK.
 */
export function computeWakeUpWarmUpDelayMs(
  randomFn: () => number = Math.random,
  config: MasterScheduleConfig = DEFAULT_MASTER_SCHEDULE_CONFIG,
): number {
  const min = Math.max(0, config.warmUpMinMs);
  const max = Math.max(min, config.warmUpMaxMs);
  const clamped = Math.min(1, Math.max(0, randomFn()));
  return Math.round(min + clamped * (max - min));
}
