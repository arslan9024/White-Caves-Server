/**
 * campaignPacing.fp.ts — Pure FP (AEG-046)
 * Warm-Up & Reply-Ratio Guard for WhatsApp outreach sessions.
 * - Daily send-cap ramping for fresh WhatsApp sessions.
 * - Auto-pause if 40 consecutive outbound messages receive 0 replies.
 * Zero I/O imports.
 */

export const CONSECUTIVE_ZERO_REPLY_LIMIT = 40;
export const MASTER_CLOSER_PHONE = '+971563616136';

/**
 * 7-day post-review warm-up profile for Master Closer (+971563616136):
 * - Days 1-2: 2-3/day (Day 1 = 2, Day 2 = 3)
 * - Days 3-4: 5/day
 * - Days 5-7: 10/day
 * - Day 8+: matures to DEFAULT_WARMUP_RAMP.matureCap
 */
export function getMasterCloserPostReviewDailyCap(postReviewDay: number): number {
  const day = Math.max(1, Math.floor(postReviewDay));
  if (day === 1) return 2;
  if (day === 2) return 3;
  if (day <= 4) return 5;
  if (day <= 7) return 10;
  return DEFAULT_WARMUP_RAMP.matureCap;
}

export interface WarmUpRampSchedule {
  readonly day1Cap: number;
  readonly day2Cap: number;
  readonly day3Cap: number;
  readonly day4To6Cap: number;
  readonly matureCap: number;
}

export const DEFAULT_WARMUP_RAMP: WarmUpRampSchedule = {
  day1Cap: 15,
  day2Cap: 30,
  day3Cap: 60,
  day4To6Cap: 120,
  matureCap: 250,
};

export interface SessionPacingState {
  readonly sessionAgeDays: number;
  readonly sentToday: number;
  readonly consecutiveZeroReplies: number;
}

export interface PacingDecision {
  readonly allowed: boolean;
  readonly dailyCap: number;
  readonly remainingToday: number;
  readonly autoPaused: boolean;
  readonly reason: 'OK' | 'DAILY_WARMUP_CAP_REACHED' | 'CONSECUTIVE_ZERO_REPLY_PAUSE';
}

/**
 * Computes the daily send cap for a WhatsApp session based on its age in days.
 */
export function getDailyWarmUpCap(
  sessionAgeDays: number,
  schedule: WarmUpRampSchedule = DEFAULT_WARMUP_RAMP
): number {
  const age = Math.max(0, Math.floor(sessionAgeDays));
  if (age <= 1) return schedule.day1Cap;
  if (age === 2) return schedule.day2Cap;
  if (age === 3) return schedule.day3Cap;
  if (age <= 6) return schedule.day4To6Cap;
  return schedule.matureCap;
}

/**
 * Evaluates whether a session may send another campaign message, enforcing
 * both the daily warm-up cap and the 40-consecutive-zero-reply auto-pause.
 */
export function evaluateCampaignPacing(
  state: SessionPacingState,
  schedule: WarmUpRampSchedule = DEFAULT_WARMUP_RAMP
): PacingDecision {
  const dailyCap = getDailyWarmUpCap(state.sessionAgeDays, schedule);
  const remainingToday = Math.max(0, dailyCap - Math.max(0, state.sentToday));

  if (state.consecutiveZeroReplies >= CONSECUTIVE_ZERO_REPLY_LIMIT) {
    return {
      allowed: false,
      dailyCap,
      remainingToday,
      autoPaused: true,
      reason: 'CONSECUTIVE_ZERO_REPLY_PAUSE',
    };
  }

  if (remainingToday <= 0) {
    return {
      allowed: false,
      dailyCap,
      remainingToday: 0,
      autoPaused: false,
      reason: 'DAILY_WARMUP_CAP_REACHED',
    };
  }

  return {
    allowed: true,
    dailyCap,
    remainingToday,
    autoPaused: false,
    reason: 'OK',
  };
}

/**
 * Pure state transition when an outbound message is sent or an inbound reply arrives.
 */
export function recordOutboundSend(state: SessionPacingState): SessionPacingState {
  return {
    ...state,
    sentToday: state.sentToday + 1,
    consecutiveZeroReplies: state.consecutiveZeroReplies + 1,
  };
}

export function recordInboundReply(state: SessionPacingState): SessionPacingState {
  return {
    ...state,
    consecutiveZeroReplies: 0,
  };
}
