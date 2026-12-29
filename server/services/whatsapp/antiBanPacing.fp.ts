/**
 * Pure Anti-Ban Formula Engine (AEG-042, AEG-046, AEG-043-P)
 *
 * Pure mathematical pacing & quota formulas per SIM profile:
 *   - MASTER (+971505760056): Hard-blocks cold bulk campaign blasts; HOT/closing/manual only.
 *   - PROBATION (+971563616136): Progressive Day-N formula (Day 1 = 6/day, 2/hr, 18-35m gap).
 *   - HUNTER: 120s-260s inter-lead gap, max 15 leads/hour, 45m cooldown after every 5 leads.
 *   - Quiet Hours (Asia/Dubai) & Health Guard (auth_failure / rate-limit / consecutive ack < 1).
 */

import { SOVEREIGN_MASTER_PHONE_E164 } from './fleet/fleetRoles.constants.js';
import { checkDubaiQuietHours } from './dubaiQuietHours.fp.js';

export type SimAccountTier = 'MASTER' | 'PROBATION' | 'HUNTER';
export type OutreachTrafficType = 'COLD_CAMPAIGN' | 'WARM_REPLY' | 'HOT_CLOSING' | 'MANUAL';

export interface SimPacingState {
  readonly phoneDigits: string;
  readonly phoneNumber?: string;
  readonly tier: SimAccountTier;
  readonly probationDay?: number;
  readonly nextAvailableAt: Date | null;
  readonly sentThisHour: number;
  readonly sentToday: number;
  readonly batchStreakCount: number;
  readonly consecutiveAckFailures: number;
  readonly isPaused: boolean;
  readonly pauseReason?: string | null;
}

export interface DispatchEligibility {
  readonly allowed: boolean;
  readonly reason: string;
  readonly canSendColdCampaign: boolean;
  readonly retryAfterMs: number;
  readonly maskedPhone: string;
}

export interface NextCooldownResult {
  readonly nextAvailableAt: Date;
  readonly cooldownMs: number;
  readonly batchStreakCount: number;
  readonly triggeredBatchCooldown: boolean;
}

export const MASTER_PHONE_DIGITS = SOVEREIGN_MASTER_PHONE_E164.replace(/\D/g, '');
export const PROBATION_PHONE_DIGITS = '971563616136';

export const HUNTER_MIN_GAP_MS = 120_000; // 2.0 min
export const HUNTER_MAX_GAP_MS = 260_000; // 4.33 min
export const HUNTER_HOURLY_CAP = 15;
export const HUNTER_BATCH_SIZE = 5;
export const HUNTER_BATCH_COOLDOWN_MS = 45 * 60_000; // 45 min

export const PROBATION_MIN_GAP_MS = 18 * 60_000; // 18 min
export const PROBATION_MAX_GAP_MS = 35 * 60_000; // 35 min
export const PROBATION_HOURLY_CAP = 2;
export const PROBATION_DAY1_DAILY_CAP = 6;

export const MAX_CONSECUTIVE_ACK_FAILURES = 3;
export const NIGHT_QUIET_START_HOUR = 21; // 21:00 Asia/Dubai
export const NIGHT_QUIET_END_HOUR = 9; // 09:00 Asia/Dubai

/**
 * Masks a phone number per AEG-043-P (e.g. +97150***0056).
 */
export function maskPhoneNumber(phone?: string): string {
  if (!phone) return '';
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7) return '***';
  const prefix = trimmed.startsWith('+') ? '+' : '';
  return `${prefix}${digits.slice(0, 5)}***${digits.slice(-4)}`;
}

/**
 * Resolves effective tier from phone number overrides or declared tier.
 */
export function resolveSimTier(declaredTier: SimAccountTier, phone?: string): SimAccountTier {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits.endsWith(MASTER_PHONE_DIGITS)) return 'MASTER';
  if (digits.endsWith(PROBATION_PHONE_DIGITS)) return 'PROBATION';
  return declaredTier;
}

/**
 * Returns the hour (0-23) in Asia/Dubai timezone.
 */
export function getDubaiHour(now: Date): number {
  const formatted = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dubai',
    hour: '2-digit',
    hour12: false,
  }).format(now);
  return Number.parseInt(formatted, 10) % 24;
}

/**
 * Checks whether the given timestamp falls within Asia/Dubai quiet hours (delegates to dubaiQuietHours.fp.ts SSOT).
 */
export function isDubaiQuietHours(now: Date): boolean {
  return checkDubaiQuietHours(now).blocked;
}

/**
 * Progressive Day-N daily cap for PROBATION SIMs: Day 1 = 6, +3/day up to 30/day.
 */
export function getProbationDailyCap(probationDay = 1): number {
  const day = Math.max(1, Math.floor(probationDay));
  return Math.min(30, PROBATION_DAY1_DAILY_CAP + (day - 1) * 3);
}

function deterministicFraction(seed: number): number {
  const x = Math.sin(seed * 91.3458 + 17.13) * 47453.5453;
  return x - Math.floor(x);
}

/**
 * Computes randomized inter-lead gap in [120s, 260s] for HUNTER or [18m, 35m] for PROBATION.
 */
export function computeInterLeadGapMs(tier: SimAccountTier, seed = 1): number {
  const frac = deterministicFraction(seed);
  if (tier === 'PROBATION') {
    return Math.round(PROBATION_MIN_GAP_MS + frac * (PROBATION_MAX_GAP_MS - PROBATION_MIN_GAP_MS));
  }
  if (tier === 'HUNTER') {
    return Math.round(HUNTER_MIN_GAP_MS + frac * (HUNTER_MAX_GAP_MS - HUNTER_MIN_GAP_MS));
  }
  return 0;
}

/**
 * Evaluates whether a SIM can dispatch a message at `nowDubai` for `trafficType`.
 */
export function evaluateSimDispatch(
  state: SimPacingState,
  trafficType: OutreachTrafficType,
  nowDubai: Date
): DispatchEligibility {
  const tier = resolveSimTier(state.tier, state.phoneNumber);
  const maskedPhone = maskPhoneNumber(state.phoneNumber);
  const canSendColdCampaign = tier === 'HUNTER';

  if (state.isPaused) {
    return {
      allowed: false,
      reason: `SIM_PAUSED: ${state.pauseReason ?? 'health_guard'}`,
      canSendColdCampaign,
      retryAfterMs: HUNTER_BATCH_COOLDOWN_MS,
      maskedPhone,
    };
  }

  if (state.consecutiveAckFailures >= MAX_CONSECUTIVE_ACK_FAILURES) {
    return {
      allowed: false,
      reason: 'HEALTH_GUARD_ACK_FAILURES',
      canSendColdCampaign,
      retryAfterMs: HUNTER_BATCH_COOLDOWN_MS,
      maskedPhone,
    };
  }

  if (tier === 'MASTER' && trafficType === 'COLD_CAMPAIGN') {
    return {
      allowed: false,
      reason: 'MASTER_COLD_CAMPAIGN_BLOCKED',
      canSendColdCampaign: false,
      retryAfterMs: 0,
      maskedPhone,
    };
  }

  if (tier === 'PROBATION' && trafficType === 'COLD_CAMPAIGN') {
    return {
      allowed: false,
      reason: 'PROBATION_COLD_CAMPAIGN_BLOCKED',
      canSendColdCampaign: false,
      retryAfterMs: 0,
      maskedPhone,
    };
  }

  if (trafficType !== 'MANUAL' && trafficType !== 'HOT_CLOSING' && isDubaiQuietHours(nowDubai)) {
    return {
      allowed: false,
      reason: 'NIGHT_QUIET_HOURS',
      canSendColdCampaign,
      retryAfterMs: 60 * 60_000,
      maskedPhone,
    };
  }

  if (state.nextAvailableAt && nowDubai.getTime() < state.nextAvailableAt.getTime()) {
    return {
      allowed: false,
      reason: 'COOLDOWN_ACTIVE',
      canSendColdCampaign,
      retryAfterMs: state.nextAvailableAt.getTime() - nowDubai.getTime(),
      maskedPhone,
    };
  }

  if (tier === 'PROBATION') {
    const dailyCap = getProbationDailyCap(state.probationDay);
    if (state.sentToday >= dailyCap) {
      return {
        allowed: false,
        reason: 'PROBATION_DAILY_CAP_REACHED',
        canSendColdCampaign: false,
        retryAfterMs: 60 * 60_000,
        maskedPhone,
      };
    }
    if (state.sentThisHour >= PROBATION_HOURLY_CAP) {
      return {
        allowed: false,
        reason: 'PROBATION_HOURLY_CAP_REACHED',
        canSendColdCampaign: false,
        retryAfterMs: 30 * 60_000,
        maskedPhone,
      };
    }
  }

  if (tier === 'HUNTER' && state.sentThisHour >= HUNTER_HOURLY_CAP) {
    return {
      allowed: false,
      reason: 'HUNTER_HOURLY_CAP_REACHED',
      canSendColdCampaign: true,
      retryAfterMs: 30 * 60_000,
      maskedPhone,
    };
  }

  return {
    allowed: true,
    reason: 'OK',
    canSendColdCampaign,
    retryAfterMs: 0,
    maskedPhone,
  };
}

/**
 * Computes the next cooldown timestamp immediately after a 3-bubble sequence completes.
 */
export function computeNextCooldown(
  tier: SimAccountTier,
  currentBatchStreak: number,
  completedAt: Date,
  seed = 1
): NextCooldownResult {
  const nextStreak = currentBatchStreak + 1;
  if (tier === 'HUNTER' && nextStreak >= HUNTER_BATCH_SIZE) {
    return {
      nextAvailableAt: new Date(completedAt.getTime() + HUNTER_BATCH_COOLDOWN_MS),
      cooldownMs: HUNTER_BATCH_COOLDOWN_MS,
      batchStreakCount: 0,
      triggeredBatchCooldown: true,
    };
  }

  const gapMs = computeInterLeadGapMs(tier, seed);
  return {
    nextAvailableAt: new Date(completedAt.getTime() + gapMs),
    cooldownMs: gapMs,
    batchStreakCount: nextStreak,
    triggeredBatchCooldown: false,
  };
}

/**
 * Determines whether a SIM should be auto-paused on health/rate-limit signals.
 */
export function shouldAutoPauseSim(signal: {
  readonly authFailure?: boolean;
  readonly rateLimited?: boolean;
  readonly consecutiveAckFailures?: number;
}): { readonly pause: boolean; readonly reason: string | null } {
  if (signal.authFailure) return { pause: true, reason: 'AUTH_FAILURE' };
  if (signal.rateLimited) return { pause: true, reason: 'RATE_LIMITED' };
  if ((signal.consecutiveAckFailures ?? 0) >= MAX_CONSECUTIVE_ACK_FAILURES) {
    return { pause: true, reason: 'CONSECUTIVE_ACK_FAILURES' };
  }
  return { pause: false, reason: null };
}
