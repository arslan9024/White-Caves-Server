/**
 * ninaFleetPacing.fp.ts — Pure FP Fleet Pacing & Probation Policy (AEG-046 / AEG-042)
 *
 * Enforces tier-specific routing, progressive probation caps, dynamic delays,
 * batch cooldowns, and Asia/Dubai hunting windows across the Nina WhatsApp fleet.
 */

export type SimFleetTier = 'PRIMARY_MASTER' | 'PROBATION_2X_STRICT' | 'FLEET_HUNTERS';
export type LeadTemperature = 'ICE_COLD' | 'COLD' | 'WARM' | 'HOT' | 'CLOSING';
export type OutreachMode = 'COLD_BULK_BLAST' | 'DIRECT_HUNTING' | 'REPLY_FOLLOWUP' | 'CLOSING';

export interface PacingSimProfile {
  phoneNumber: string;
  tier: SimFleetTier;
  /** Probation day d >= 1 (only used for PROBATION_2X_STRICT) */
  probationDay: number;
  /** Base daily cap B_cap */
  baseDailyCap: number;
  /** Base delay in seconds B_delay */
  baseDelaySec: number;
  /** Sends completed today n */
  sendsToday: number;
  /** Sends completed in current hour */
  sendsThisHour: number;
  /** Consecutive send failures */
  consecutiveFailures: number;
  /** Epoch ms until which SIM is paused (e.g. 6h failure pause) */
  pausedUntilMs?: number | null;
}

export interface LeadRoutingContext {
  temperature: LeadTemperature;
  mode: OutreachMode;
  inboundCount: number;
  isQualifiedReply?: boolean;
}

export interface PacingDecision {
  allowed: boolean;
  reason?: string;
  tier: SimFleetTier;
  dailyCap: number;
  hourlyCap: number;
  nextDelaySec: number;
  batchCooldownMinutes: number;
  requiresBatchCooldown: boolean;
  strengthMultiplier: number;
  escalateToPrimaryMaster: boolean;
  resetProbationDay: boolean;
  pauseDurationMs: number;
}

export const PRIMARY_MASTER_DIGITS = '971505760056';
export const PROBATION_STRICT_DIGITS = '971563616136';
export const PROBATION_PAUSE_MS = 6 * 60 * 60 * 1000;
export const PROBATION_BATCH_COOLDOWN_MINUTES = 45;

export function normalizeFleetDigits(phone: string): string {
  return String(phone || '').replace(/\D/g, '').replace(/^00/, '');
}

export function resolveSimFleetTier(phone: string): SimFleetTier {
  const digits = normalizeFleetDigits(phone);
  if (digits.endsWith('505760056') || digits === PRIMARY_MASTER_DIGITS) {
    return 'PRIMARY_MASTER';
  }
  if (digits.endsWith('563616136') || digits === PROBATION_STRICT_DIGITS) {
    return 'PROBATION_2X_STRICT';
  }
  return 'FLEET_HUNTERS';
}

/**
 * C_day(d) = min(floor(0.5 * B_cap), 6 + 3 * (d - 1))
 */
export function computeProbationDailyCap(day: number, baseCap: number): number {
  const d = Math.max(1, Math.floor(day));
  const halfBase = Math.floor(0.5 * Math.max(1, baseCap));
  return Math.max(1, Math.min(halfBase, 6 + 3 * (d - 1)));
}

/**
 * C_hour(d) = max(2, ceil(C_day(d) / 6))
 */
export function computeProbationHourlyCap(dailyCap: number): number {
  return Math.max(2, Math.ceil(dailyCap / 6));
}

/**
 * D_next(d, n) = (2.5 + 7 / (d + 1)) * B_delay * (1 + n / C_day(d)) + U(45s, 120s)
 */
export function computeProbationDynamicDelaySec(
  day: number,
  sendsToday: number,
  dailyCap: number,
  baseDelaySec: number,
  randomUnit = Math.random(),
): number {
  const d = Math.max(1, Math.floor(day));
  const cDay = Math.max(1, dailyCap);
  const n = Math.max(0, sendsToday);
  const u = Math.max(0, Math.min(1, randomUnit));
  const jitterSec = 45 + u * (120 - 45);
  const factor = 2.5 + 7 / (d + 1);
  const loadMultiplier = 1 + n / cDay;
  return Math.round(factor * Math.max(1, baseDelaySec) * loadMultiplier + jitterSec);
}

/**
 * Checks if a given Date falls within Asia/Dubai hunting hours (09:00–19:30 GST).
 */
export function isWithinAsiaDubaiHours(now: Date = new Date()): boolean {
  const dubaiStr = now.toLocaleString('en-US', {
    timeZone: 'Asia/Dubai',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
  const [hStr, mStr] = dubaiStr.split(':');
  const hour = Number(hStr);
  const minute = Number(mStr);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return false;
  const totalMinutes = hour * 60 + minute;
  return totalMinutes >= 9 * 60 && totalMinutes <= 19 * 60 + 30;
}

/**
 * Evaluates whether a SIM is allowed to send to a lead under Nina Fleet Pacing rules.
 */
export function evaluateFleetPacing(
  profile: PacingSimProfile,
  lead: LeadRoutingContext,
  now: Date = new Date(),
  randomUnit = Math.random(),
): PacingDecision {
  const tier = profile.tier ?? resolveSimFleetTier(profile.phoneNumber);
  const nowMs = now.getTime();

  if (profile.pausedUntilMs && nowMs < profile.pausedUntilMs) {
    return {
      allowed: false,
      reason: 'SIM_PAUSED_AFTER_FAILURES',
      tier,
      dailyCap: 0,
      hourlyCap: 0,
      nextDelaySec: 0,
      batchCooldownMinutes: 0,
      requiresBatchCooldown: false,
      strengthMultiplier: 1,
      escalateToPrimaryMaster: false,
      resetProbationDay: false,
      pauseDurationMs: profile.pausedUntilMs - nowMs,
    };
  }

  if (tier === 'PRIMARY_MASTER') {
    const isColdBulk =
      lead.mode === 'COLD_BULK_BLAST' ||
      lead.temperature === 'ICE_COLD' ||
      lead.temperature === 'COLD';
    const isAllowedPrimary =
      !isColdBulk &&
      (lead.temperature === 'HOT' ||
        lead.temperature === 'CLOSING' ||
        lead.mode === 'DIRECT_HUNTING' ||
        lead.mode === 'CLOSING');

    return {
      allowed: isAllowedPrimary,
      reason: isAllowedPrimary ? undefined : 'PRIMARY_MASTER_BLOCKS_COLD_BULK',
      tier,
      dailyCap: profile.baseDailyCap,
      hourlyCap: Math.max(2, Math.ceil(profile.baseDailyCap / 6)),
      nextDelaySec: profile.baseDelaySec,
      batchCooldownMinutes: 0,
      requiresBatchCooldown: false,
      strengthMultiplier: 1,
      escalateToPrimaryMaster: false,
      resetProbationDay: false,
      pauseDurationMs: 0,
    };
  }

  if (tier === 'PROBATION_2X_STRICT') {
    if (profile.consecutiveFailures >= 2) {
      return {
        allowed: false,
        reason: 'PROBATION_CONSECUTIVE_FAILURES_RESET',
        tier,
        dailyCap: computeProbationDailyCap(1, profile.baseDailyCap),
        hourlyCap: computeProbationHourlyCap(computeProbationDailyCap(1, profile.baseDailyCap)),
        nextDelaySec: 0,
        batchCooldownMinutes: PROBATION_BATCH_COOLDOWN_MINUTES,
        requiresBatchCooldown: true,
        strengthMultiplier: 0.5,
        escalateToPrimaryMaster: false,
        resetProbationDay: true,
        pauseDurationMs: PROBATION_PAUSE_MS,
      };
    }

    const replyGated =
      (lead.temperature === 'WARM' || lead.temperature === 'HOT') && lead.inboundCount >= 1;
    if (!replyGated) {
      return {
        allowed: false,
        reason: 'PROBATION_REQUIRES_REPLY_GATED_WARM_HOT',
        tier,
        dailyCap: computeProbationDailyCap(profile.probationDay, profile.baseDailyCap),
        hourlyCap: computeProbationHourlyCap(
          computeProbationDailyCap(profile.probationDay, profile.baseDailyCap),
        ),
        nextDelaySec: 0,
        batchCooldownMinutes: PROBATION_BATCH_COOLDOWN_MINUTES,
        requiresBatchCooldown: false,
        strengthMultiplier: 0.5,
        escalateToPrimaryMaster: false,
        resetProbationDay: false,
        pauseDurationMs: 0,
      };
    }

    const dailyCap = computeProbationDailyCap(profile.probationDay, profile.baseDailyCap);
    const hourlyCap = computeProbationHourlyCap(dailyCap);
    if (profile.sendsToday >= dailyCap || profile.sendsThisHour >= hourlyCap) {
      return {
        allowed: false,
        reason: profile.sendsToday >= dailyCap ? 'PROBATION_DAILY_CAP_REACHED' : 'PROBATION_HOURLY_CAP_REACHED',
        tier,
        dailyCap,
        hourlyCap,
        nextDelaySec: 0,
        batchCooldownMinutes: PROBATION_BATCH_COOLDOWN_MINUTES,
        requiresBatchCooldown: false,
        strengthMultiplier: 0.5,
        escalateToPrimaryMaster: false,
        resetProbationDay: false,
        pauseDurationMs: 0,
      };
    }

    const batchInterval = profile.probationDay <= 7 ? 3 : 5;
    const requiresBatchCooldown =
      profile.sendsToday > 0 && profile.sendsToday % batchInterval === 0;
    const nextDelaySec = computeProbationDynamicDelaySec(
      profile.probationDay,
      profile.sendsToday,
      dailyCap,
      profile.baseDelaySec,
      randomUnit,
    );

    return {
      allowed: true,
      tier,
      dailyCap,
      hourlyCap,
      nextDelaySec,
      batchCooldownMinutes: PROBATION_BATCH_COOLDOWN_MINUTES,
      requiresBatchCooldown,
      strengthMultiplier: 0.5,
      escalateToPrimaryMaster: false,
      resetProbationDay: false,
      pauseDurationMs: 0,
    };
  }

  // FLEET_HUNTERS
  const inDubaiHours = isWithinAsiaDubaiHours(now);
  const isColdHunting = lead.temperature === 'ICE_COLD' || lead.temperature === 'COLD';
  const strengthMultiplier = isColdHunting && inDubaiHours ? 2.0 : 1.0;
  const escalateToPrimaryMaster = Boolean(lead.isQualifiedReply);

  if (isColdHunting && !inDubaiHours) {
    return {
      allowed: false,
      reason: 'OUTSIDE_ASIA_DUBAI_HUNTING_HOURS',
      tier,
      dailyCap: profile.baseDailyCap,
      hourlyCap: Math.max(2, Math.ceil(profile.baseDailyCap / 6)),
      nextDelaySec: profile.baseDelaySec,
      batchCooldownMinutes: 0,
      requiresBatchCooldown: false,
      strengthMultiplier: 1.0,
      escalateToPrimaryMaster,
      resetProbationDay: false,
      pauseDurationMs: 0,
    };
  }

  return {
    allowed: true,
    tier,
    dailyCap: Math.round(profile.baseDailyCap * strengthMultiplier),
    hourlyCap: Math.max(2, Math.ceil((profile.baseDailyCap * strengthMultiplier) / 6)),
    nextDelaySec: profile.baseDelaySec,
    batchCooldownMinutes: 0,
    requiresBatchCooldown: false,
    strengthMultiplier,
    escalateToPrimaryMaster,
    resetProbationDay: false,
    pauseDurationMs: 0,
  };
}
