/**
 * fleetReviewGuard.fp.ts — Pure FP review & probation guard for WhatsApp Fleet.
 * Blocks UNDER_REVIEW SIMs from auto-reconnect / boot recovery and enforces
 * PROBATION_2X_STRICT pacing caps (20 msgs/day, 2x cooldown, 15 clean sends).
 * AEG-042 (<350 lines) | AEG-046 (pure FP)
 */

export type FleetPacingMode = 'STANDARD' | 'PROBATION_2X_STRICT' | 'UNDER_REVIEW';

export interface ReviewGuardSimInput {
  phoneDigits: string;
  status: string;
  pacingMode?: FleetPacingMode | string;
  consecutiveCleanSends?: number;
}

export interface ReviewGuardEvaluation {
  blockedFromAutoReconnect: boolean;
  canManualClearReview: boolean;
  reviewGuardReason: string | null;
}

export const PROBATION_DAILY_LIMIT = 20;
export const PROBATION_COOLDOWN_MULTIPLIER = 2;
export const PROBATION_PROMOTION_CLEAN_SENDS = 15;

export function isSimUnderReview(sim: ReviewGuardSimInput): boolean {
  return (
    sim.status.toUpperCase() === 'UNDER_REVIEW' ||
    sim.pacingMode?.toUpperCase() === 'UNDER_REVIEW'
  );
}

export function isSimBlockedFromAutoReconnect(sim: ReviewGuardSimInput): boolean {
  return isSimUnderReview(sim);
}

export function evaluateReviewGuard(sim: ReviewGuardSimInput): ReviewGuardEvaluation {
  if (isSimUnderReview(sim)) {
    return {
      blockedFromAutoReconnect: true,
      canManualClearReview: true,
      reviewGuardReason:
        'Isolated under WhatsApp review — skipped by auto-reconnect until manually cleared.',
    };
  }
  return {
    blockedFromAutoReconnect: false,
    canManualClearReview: false,
    reviewGuardReason: null,
  };
}

export function getProbationPacingCaps(consecutiveCleanSends: number): {
  pacingMode: FleetPacingMode;
  dailyLimit: number;
  cooldownMultiplier: number;
  promotedToStandard: boolean;
} {
  if (consecutiveCleanSends >= PROBATION_PROMOTION_CLEAN_SENDS) {
    return {
      pacingMode: 'STANDARD',
      dailyLimit: 40,
      cooldownMultiplier: 1,
      promotedToStandard: true,
    };
  }
  return {
    pacingMode: 'PROBATION_2X_STRICT',
    dailyLimit: PROBATION_DAILY_LIMIT,
    cooldownMultiplier: PROBATION_COOLDOWN_MULTIPLIER,
    promotedToStandard: false,
  };
}
