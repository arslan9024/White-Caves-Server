import {
  ACK_RECOVERY_BONUS,
  DEFAULT_SIM_DAILY_CAP,
  GENERIC_ERROR_PENALTY,
  HEALTH_SCORE_MIN_THRESHOLD,
  MAX_CONSECUTIVE_SIM_ERRORS,
  NO_LID_ERROR_PENALTY,
} from './simHealthTelemetry.constants.js';
import type {
  SimCandidateScore,
  SimFleetHealthSummary,
  SimHealthRecord,
} from './simHealthTelemetry.types.js';

/** Returns YYYY-MM-DD in Asia/Dubai (UTC+4) for daily quota resets. */
export function getDubaiDayKey(nowMs = Date.now()): string {
  const dubaiMs = nowMs + 4 * 60 * 60 * 1000;
  return new Date(dubaiMs).toISOString().slice(0, 10);
}

export function createInitialSimHealthRecord(digits: string, nowMs = Date.now()): SimHealthRecord {
  return {
    digits,
    sentToday: 0,
    ackedToday: 0,
    failedToday: 0,
    consecutiveErrors: 0,
    noLidErrorsToday: 0,
    lastAckAtMs: null,
    lastErrorAtMs: null,
    lastErrorReason: null,
    healthScore: 100,
    quotaDayKey: getDubaiDayKey(nowMs),
  };
}

export function rollDailyQuotaIfNeeded(
  record: SimHealthRecord,
  nowMs = Date.now()
): SimHealthRecord {
  const todayKey = getDubaiDayKey(nowMs);
  if (record.quotaDayKey === todayKey) return record;
  return {
    ...record,
    sentToday: 0,
    ackedToday: 0,
    failedToday: 0,
    noLidErrorsToday: 0,
    consecutiveErrors: 0,
    healthScore: Math.max(record.healthScore, 80),
    quotaDayKey: todayKey,
  };
}

export function recordSimSendSuccess(
  record: SimHealthRecord,
  nowMs = Date.now()
): SimHealthRecord {
  const current = rollDailyQuotaIfNeeded(record, nowMs);
  return {
    ...current,
    sentToday: current.sentToday + 1,
    consecutiveErrors: 0,
    healthScore: Math.min(100, current.healthScore + 2),
  };
}

export function recordSimAck(
  record: SimHealthRecord,
  nowMs = Date.now()
): SimHealthRecord {
  const current = rollDailyQuotaIfNeeded(record, nowMs);
  return {
    ...current,
    ackedToday: current.ackedToday + 1,
    consecutiveErrors: 0,
    lastAckAtMs: nowMs,
    healthScore: Math.min(100, current.healthScore + ACK_RECOVERY_BONUS),
  };
}

export function recordSimSendFailure(
  record: SimHealthRecord,
  reason: string,
  nowMs = Date.now()
): SimHealthRecord {
  const current = rollDailyQuotaIfNeeded(record, nowMs);
  const isNoLid = /no\s+lid/i.test(reason);
  const penalty = isNoLid ? NO_LID_ERROR_PENALTY : GENERIC_ERROR_PENALTY;
  return {
    ...current,
    failedToday: current.failedToday + 1,
    consecutiveErrors: isNoLid ? current.consecutiveErrors : current.consecutiveErrors + 1,
    noLidErrorsToday: current.noLidErrorsToday + (isNoLid ? 1 : 0),
    lastErrorAtMs: nowMs,
    lastErrorReason: reason.slice(0, 160),
    healthScore: Math.max(0, current.healthScore - penalty),
  };
}

export function scoreSimCandidate(params: {
  record: SimHealthRecord;
  isConnected: boolean;
  inCooldown: boolean;
  hourlyUsed: number;
  hourlyLimit: number;
  dailyLimit?: number;
}): SimCandidateScore {
  const dailyLimit = params.dailyLimit ?? DEFAULT_SIM_DAILY_CAP;
  const { record, isConnected, inCooldown, hourlyUsed, hourlyLimit } = params;

  if (!isConnected) {
    return {
      digits: record.digits,
      healthScore: record.healthScore,
      hourlyUsed,
      hourlyLimit,
      dailyUsed: record.sentToday,
      dailyLimit,
      compositeScore: -1,
      eligible: false,
      ineligibleReason: 'disconnected',
    };
  }
  if (inCooldown) {
    return {
      digits: record.digits,
      healthScore: record.healthScore,
      hourlyUsed,
      hourlyLimit,
      dailyUsed: record.sentToday,
      dailyLimit,
      compositeScore: -1,
      eligible: false,
      ineligibleReason: 'cooldown',
    };
  }
  if (record.sentToday >= dailyLimit) {
    return {
      digits: record.digits,
      healthScore: record.healthScore,
      hourlyUsed,
      hourlyLimit,
      dailyUsed: record.sentToday,
      dailyLimit,
      compositeScore: -1,
      eligible: false,
      ineligibleReason: 'daily_cap_reached',
    };
  }
  if (hourlyUsed >= hourlyLimit) {
    return {
      digits: record.digits,
      healthScore: record.healthScore,
      hourlyUsed,
      hourlyLimit,
      dailyUsed: record.sentToday,
      dailyLimit,
      compositeScore: -1,
      eligible: false,
      ineligibleReason: 'hourly_cap_reached',
    };
  }
  if (
    record.consecutiveErrors >= MAX_CONSECUTIVE_SIM_ERRORS ||
    record.healthScore < HEALTH_SCORE_MIN_THRESHOLD
  ) {
    return {
      digits: record.digits,
      healthScore: record.healthScore,
      hourlyUsed,
      hourlyLimit,
      dailyUsed: record.sentToday,
      dailyLimit,
      compositeScore: -1,
      eligible: false,
      ineligibleReason: 'degraded_health',
    };
  }

  const hourlyHeadroom = Math.max(0, 1 - hourlyUsed / Math.max(1, hourlyLimit));
  const dailyHeadroom = Math.max(0, 1 - record.sentToday / Math.max(1, dailyLimit));
  const compositeScore = Math.round(
    record.healthScore * 0.5 + hourlyHeadroom * 30 + dailyHeadroom * 20
  );

  return {
    digits: record.digits,
    healthScore: record.healthScore,
    hourlyUsed,
    hourlyLimit,
    dailyUsed: record.sentToday,
    dailyLimit,
    compositeScore,
    eligible: true,
  };
}

export function summarizeFleetHealth(
  records: SimHealthRecord[],
  dailyLimit = DEFAULT_SIM_DAILY_CAP
): SimFleetHealthSummary {
  const totalTracked = records.length;
  if (totalTracked === 0) {
    return {
      totalTracked: 0,
      healthyCount: 0,
      degradedCount: 0,
      dailyCappedCount: 0,
      averageHealthScore: 100,
      records: [],
    };
  }
  const healthyCount = records.filter((r) => r.healthScore >= HEALTH_SCORE_MIN_THRESHOLD).length;
  const degradedCount = totalTracked - healthyCount;
  const dailyCappedCount = records.filter((r) => r.sentToday >= dailyLimit).length;
  const averageHealthScore = Math.round(
    records.reduce((sum, r) => sum + r.healthScore, 0) / totalTracked
  );
  return {
    totalTracked,
    healthyCount,
    degradedCount,
    dailyCappedCount,
    averageHealthScore,
    records,
  };
}
