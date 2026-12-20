/**
 * fleetPacingProbation.fp.ts — Pure dynamic quota-spread pacing, GST curfew,
 * probation auto-recovery state machine, and dry-run validation.
 * AEG-042 (<350 lines) | AEG-043-P (masked payloads) | AEG-046 (pure FP)
 */

export const GST_CURFEW_WINDOW = '09:30–19:30' as const;
export const GST_OFFSET_MS = 4 * 60 * 60 * 1000;
export const GST_START_MINUTES = 9 * 60 + 30; // 09:30
export const GST_END_MINUTES = 19 * 60 + 30; // 19:30
export const GST_WINDOW_MINUTES = GST_END_MINUTES - GST_START_MINUTES; // 600

export const STANDARD_DAILY_CAP = 40 as const;
export const PROBATION_2X_STRICT_DAILY_CAP = 20 as const;
export const UNDER_REVIEW_DAILY_CAP = 0 as const;
export const PROBATION_RECOVERY_CLEAN_SENDS = 15 as const;
export const JITTER_RATIO = 0.15 as const;

export type PacingMode = 'STANDARD' | 'PROBATION_2X_STRICT' | 'UNDER_REVIEW';

export interface SimProbationState {
  readonly pacingMode: PacingMode;
  readonly sentToday: number;
  readonly dailyLimit: 40 | 20 | 0;
  readonly consecutiveCleanSends: number;
  readonly recoveryThreshold: 15;
  readonly nextEligibleAtMs: number;
}

export interface ProbationEvent {
  readonly type: 'DISCONNECT_OR_ERROR' | 'RECONNECT_VERIFIED' | 'ACK_CONFIRMED';
  readonly ack?: number;
  readonly nowMs?: number;
}

export interface ProbationTransitionResult {
  readonly nextState: SimProbationState;
  readonly transitioned: boolean;
  readonly fromMode: PacingMode;
  readonly toMode: PacingMode;
}

export interface GstCurfewStatus {
  readonly withinWindow: boolean;
  readonly curfewActive: boolean;
  readonly curfewWindowGst: typeof GST_CURFEW_WINDOW;
  readonly remainingMinutes: number;
}

export interface DynamicPacingResult {
  readonly allowed: boolean;
  readonly reason?: string;
  readonly baseIntervalMs: number;
  readonly jitteredIntervalMs: number;
  readonly nextEligibleAtMs: number;
  readonly nextEligibleInMinutes: number;
}

export interface DryRunEvaluationInput {
  readonly simState: SimProbationState;
  readonly messagePayload: string;
  readonly nowMs?: number;
}

export interface DryRunEvaluationResult {
  readonly ok: boolean;
  readonly dryRun: true;
  readonly curfewActive: boolean;
  readonly curfewWindowGst: typeof GST_CURFEW_WINDOW;
  readonly pacingMode: PacingMode;
  readonly remainingQuota: number;
  readonly violations: readonly string[];
}

export function resolveDailyLimit(pacingMode: PacingMode): 40 | 20 | 0 {
  if (pacingMode === 'UNDER_REVIEW') return UNDER_REVIEW_DAILY_CAP;
  if (pacingMode === 'PROBATION_2X_STRICT') return PROBATION_2X_STRICT_DAILY_CAP;
  return STANDARD_DAILY_CAP;
}

export function computeNextGstWindowOpenMs(nowMs: number = Date.now()): number {
  const gstDate = new Date(nowMs + GST_OFFSET_MS);
  const minutesOfDay = gstDate.getUTCHours() * 60 + gstDate.getUTCMinutes();
  const addDays = minutesOfDay >= GST_END_MINUTES ? 1 : 0;
  const openGstMs = Date.UTC(
    gstDate.getUTCFullYear(),
    gstDate.getUTCMonth(),
    gstDate.getUTCDate() + addDays,
    9,
    30,
    0,
    0,
  );
  return openGstMs - GST_OFFSET_MS;
}

export function isWithinGstCurfew(nowMs: number = Date.now()): GstCurfewStatus {
  const gstDate = new Date(nowMs + GST_OFFSET_MS);
  const minutesOfDay = gstDate.getUTCHours() * 60 + gstDate.getUTCMinutes();
  const withinWindow = minutesOfDay >= GST_START_MINUTES && minutesOfDay < GST_END_MINUTES;
  const remainingMinutes = withinWindow ? Math.max(1, GST_END_MINUTES - minutesOfDay) : 0;

  return Object.freeze({
    withinWindow,
    curfewActive: !withinWindow,
    curfewWindowGst: GST_CURFEW_WINDOW,
    remainingMinutes,
  });
}

export function computeDynamicQuotaSpreadMs(params: {
  readonly sentToday: number;
  readonly dailyLimit: number;
  readonly pacingMode: PacingMode;
  readonly nowMs?: number;
  readonly jitterFactor?: number;
}): DynamicPacingResult {
  const nowMs = params.nowMs ?? Date.now();
  const curfew = isWithinGstCurfew(nowMs);

  if (curfew.curfewActive) {
    const nextOpenMs = computeNextGstWindowOpenMs(nowMs);
    return Object.freeze({
      allowed: false,
      reason: 'GST_CURFEW_ACTIVE',
      baseIntervalMs: 0,
      jitteredIntervalMs: 0,
      nextEligibleAtMs: nextOpenMs,
      nextEligibleInMinutes: Math.max(1, Math.ceil((nextOpenMs - nowMs) / 60_000)),
    });
  }

  if (params.pacingMode === 'UNDER_REVIEW' || params.dailyLimit <= 0) {
    return Object.freeze({
      allowed: false,
      reason: 'SIM_UNDER_REVIEW',
      baseIntervalMs: 0,
      jitteredIntervalMs: 0,
      nextEligibleAtMs: nowMs,
      nextEligibleInMinutes: 0,
    });
  }

  if (params.sentToday >= params.dailyLimit) {
    return Object.freeze({
      allowed: false,
      reason: 'DAILY_QUOTA_EXHAUSTED',
      baseIntervalMs: 0,
      jitteredIntervalMs: 0,
      nextEligibleAtMs: nowMs,
      nextEligibleInMinutes: 0,
    });
  }

  const remainingQuota = Math.max(1, params.dailyLimit - params.sentToday);
  const remainingWindowMs = curfew.remainingMinutes * 60_000;
  const multiplier = params.pacingMode === 'PROBATION_2X_STRICT' ? 2 : 1;
  const baseIntervalMs = Math.round((remainingWindowMs / remainingQuota) * multiplier);

  const rawJitter = params.jitterFactor ?? (((Date.now() % 1000) / 1000) * 2 - 1) * JITTER_RATIO;
  const clampedJitter = Math.max(-JITTER_RATIO, Math.min(JITTER_RATIO, rawJitter));
  const jitteredIntervalMs = Math.max(1_000, Math.round(baseIntervalMs * (1 + clampedJitter)));
  const nextEligibleAtMs = nowMs + jitteredIntervalMs;

  return Object.freeze({
    allowed: true,
    baseIntervalMs,
    jitteredIntervalMs,
    nextEligibleAtMs,
    nextEligibleInMinutes: Math.max(1, Math.round(jitteredIntervalMs / 60_000)),
  });
}

export function evaluateProbationTransition(
  state: SimProbationState,
  event: ProbationEvent,
): ProbationTransitionResult {
  const fromMode = state.pacingMode;

  if (event.type === 'DISCONNECT_OR_ERROR') {
    const nextState: SimProbationState = Object.freeze({
      ...state,
      pacingMode: 'UNDER_REVIEW',
      dailyLimit: UNDER_REVIEW_DAILY_CAP,
      consecutiveCleanSends: 0,
    });
    return Object.freeze({
      nextState,
      transitioned: fromMode !== 'UNDER_REVIEW',
      fromMode,
      toMode: 'UNDER_REVIEW',
    });
  }

  if (event.type === 'RECONNECT_VERIFIED') {
    if (fromMode === 'UNDER_REVIEW') {
      const nextState: SimProbationState = Object.freeze({
        ...state,
        pacingMode: 'PROBATION_2X_STRICT',
        dailyLimit: PROBATION_2X_STRICT_DAILY_CAP,
        consecutiveCleanSends: 0,
      });
      return Object.freeze({
        nextState,
        transitioned: true,
        fromMode,
        toMode: 'PROBATION_2X_STRICT',
      });
    }
    return Object.freeze({
      nextState: state,
      transitioned: false,
      fromMode,
      toMode: fromMode,
    });
  }

  // ACK_CONFIRMED
  if ((event.ack ?? 0) >= 1) {
    const nextClean = state.consecutiveCleanSends + 1;
    if (fromMode === 'PROBATION_2X_STRICT' && nextClean >= PROBATION_RECOVERY_CLEAN_SENDS) {
      const nextState: SimProbationState = Object.freeze({
        ...state,
        pacingMode: 'STANDARD',
        dailyLimit: STANDARD_DAILY_CAP,
        consecutiveCleanSends: nextClean,
      });
      return Object.freeze({
        nextState,
        transitioned: true,
        fromMode,
        toMode: 'STANDARD',
      });
    }
    const nextState: SimProbationState = Object.freeze({
      ...state,
      consecutiveCleanSends: nextClean,
    });
    return Object.freeze({
      nextState,
      transitioned: false,
      fromMode,
      toMode: fromMode,
    });
  }

  return Object.freeze({
    nextState: state,
    transitioned: false,
    fromMode,
    toMode: fromMode,
  });
}

const UNMASKED_PRIVACY_PATTERNS: ReadonlyArray<{ readonly code: string; readonly regex: RegExp }> = [
  { code: 'AEG_043P_PLOT_OR_UNIT_LEAK', regex: /\b(?:plot|unit|door|villa|apt)\s*(?:#|no\.?|number)?\s*\d{2,}\b/i },
  { code: 'AEG_043P_DEWA_LEAK', regex: /\bdewa\s*(?:no\.?|number|id|account)?\s*[:#-]?\s*\d{4,}\b/i },
  { code: 'AEG_043P_AGENCY_BRANDING_LEAK', regex: /\b(?:white\s*caves|whitecaves)\b/i },
];

export function evaluateCampaignDryRun(input: DryRunEvaluationInput): DryRunEvaluationResult {
  const nowMs = input.nowMs ?? Date.now();
  const curfew = isWithinGstCurfew(nowMs);
  const violations: string[] = [];

  if (curfew.curfewActive) {
    violations.push('GST_CURFEW_ACTIVE');
  }
  if (input.simState.pacingMode === 'UNDER_REVIEW' || input.simState.dailyLimit === 0) {
    violations.push('SIM_UNDER_REVIEW');
  }
  const remainingQuota = Math.max(0, input.simState.dailyLimit - input.simState.sentToday);
  if (remainingQuota <= 0 && input.simState.pacingMode !== 'UNDER_REVIEW') {
    violations.push('DAILY_QUOTA_EXHAUSTED');
  }

  for (const rule of UNMASKED_PRIVACY_PATTERNS) {
    if (rule.regex.test(input.messagePayload)) {
      violations.push(rule.code);
    }
  }

  return Object.freeze({
    ok: violations.length === 0,
    dryRun: true,
    curfewActive: curfew.curfewActive,
    curfewWindowGst: GST_CURFEW_WINDOW,
    pacingMode: input.simState.pacingMode,
    remainingQuota,
    violations: Object.freeze(violations),
  });
}
