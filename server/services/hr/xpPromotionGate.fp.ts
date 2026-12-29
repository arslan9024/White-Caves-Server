/**
 * xpPromotionGate.fp.ts — Pure FP XP-Driven Promotion & Demotion Engine (AEG-042)
 *
 * Connects:
 *   1. Two-Track Entry Gate (EXPERIENCED deal gate / FRESHER training gate)
 *   2. Verified Business Action -> XP Rewards
 *   3. XP Thresholds -> Objective Promotion / Demotion Decisions
 */

import type { CandidateTrack } from './jobOffer.types.js';
import type { JobRoleLevel } from './jobRoleCatalog.data.js';

export type XpActionType =
  | 'DEAL_COMPLETED'
  | 'TMS_TASK_COMPLETED'
  | 'STATUTORY_DLD_EJARI_GATE'
  | 'RERA_COMPLIANCE_VERIFIED';

export const XP_ACTION_REWARDS: Record<XpActionType, number> = {
  DEAL_COMPLETED: 1000,
  TMS_TASK_COMPLETED: 100,
  STATUTORY_DLD_EJARI_GATE: 500,
  RERA_COMPLIANCE_VERIFIED: 250,
} as const;

export const LEVEL_PROMOTION_XP_THRESHOLDS: Record<JobRoleLevel, number> = {
  AGENT_SPECIALIST: 2000,
  TEAM_LEADER: 5000,
  SUPERVISOR: 10000,
  ASSISTANT_MANAGER: 20000,
  MANAGER: 40000,
  DIRECTOR: 80000,
} as const;

export interface XpGateResult<T> {
  readonly ok: boolean;
  readonly status: string;
  readonly data?: T;
  readonly error?: string;
}

export type EmployeeActorType = 'HUMAN' | 'AI';

export interface XpEvaluationInput {
  readonly actorType?: EmployeeActorType;
  readonly track: CandidateTrack;
  readonly entryGateCleared: boolean;
  readonly currentLevel: JobRoleLevel;
  readonly currentXp: number;
  readonly demotionFloorXp: number;
}

export interface XpEvaluationData {
  readonly actorType: EmployeeActorType;
  readonly currentLevel: JobRoleLevel;
  readonly currentXp: number;
  readonly nextLevelThresholdXp: number;
  readonly decision: 'PROMOTE' | 'DEMOTE' | 'HOLD' | 'LOCKED';
}

export function calculateActionXp(action: XpActionType, multiplier = 1): number {
  const base = XP_ACTION_REWARDS[action] ?? 0;
  return Math.max(0, Math.round(base * Math.max(1, multiplier)));
}

export function evaluateXpPromotionOrDemotion(
  input: XpEvaluationInput
): XpGateResult<XpEvaluationData> {
  const actorType: EmployeeActorType = input.actorType ?? 'HUMAN';
  const threshold = LEVEL_PROMOTION_XP_THRESHOLDS[input.currentLevel];

  if (!input.entryGateCleared) {
    return {
      ok: false,
      status: 'ENTRY_GATE_LOCKED',
      data: {
        actorType,
        currentLevel: input.currentLevel,
        currentXp: input.currentXp,
        nextLevelThresholdXp: threshold,
        decision: 'LOCKED',
      },
      error: `Candidate (${input.track}) has not cleared their entry gate yet.`,
    };
  }

  if (input.currentXp >= threshold) {
    return {
      ok: true,
      status: 'PROMOTION_ELIGIBLE',
      data: {
        actorType,
        currentLevel: input.currentLevel,
        currentXp: input.currentXp,
        nextLevelThresholdXp: threshold,
        decision: 'PROMOTE',
      },
    };
  }

  if (input.currentXp <= input.demotionFloorXp) {
    return {
      ok: false,
      status: 'DEMOTION_FLAGGED',
      data: {
        actorType,
        currentLevel: input.currentLevel,
        currentXp: input.currentXp,
        nextLevelThresholdXp: threshold,
        decision: 'DEMOTE',
      },
      error: `XP (${input.currentXp}) is at or below demotion floor (${input.demotionFloorXp}).`,
    };
  }

  return {
    ok: true,
    status: 'HOLD_CURRENT_RANK',
    data: {
      actorType,
      currentLevel: input.currentLevel,
      currentXp: input.currentXp,
      nextLevelThresholdXp: threshold,
      decision: 'HOLD',
    },
  };
}

export interface CompetitiveRankSwapInput {
  readonly challengerId: string;
  readonly challengerXp: number;
  readonly challengerGateCleared: boolean;
  readonly incumbentId: string;
  readonly incumbentXp: number;
  readonly minLeadXpMargin?: number;
}

export interface CompetitiveRankSwapData {
  readonly swapTriggered: boolean;
  readonly newHigherSeatHolderId: string;
  readonly newLowerSeatHolderId: string;
  readonly xpMargin: number;
}

/**
 * 1.4 Evaluate competitive peer-swap when a lower-ranked employee overtakes an incumbent in XP.
 */
export function evaluateCompetitiveRankSwap(
  input: CompetitiveRankSwapInput
): XpGateResult<CompetitiveRankSwapData> {
  const marginRequired = Math.max(1, input.minLeadXpMargin ?? 1);
  const xpMargin = input.challengerXp - input.incumbentXp;

  if (!input.challengerGateCleared) {
    return {
      ok: false,
      status: 'CHALLENGER_GATE_LOCKED',
      data: {
        swapTriggered: false,
        newHigherSeatHolderId: input.incumbentId,
        newLowerSeatHolderId: input.challengerId,
        xpMargin,
      },
      error: `Challenger ${input.challengerId} has not cleared their entry gate.`,
    };
  }

  if (xpMargin >= marginRequired) {
    return {
      ok: true,
      status: 'RANK_SWAP_TRIGGERED',
      data: {
        swapTriggered: true,
        newHigherSeatHolderId: input.challengerId,
        newLowerSeatHolderId: input.incumbentId,
        xpMargin,
      },
    };
  }

  return {
    ok: true,
    status: 'NO_SWAP_INCUMBENT_LEADS',
    data: {
      swapTriggered: false,
      newHigherSeatHolderId: input.incumbentId,
      newLowerSeatHolderId: input.challengerId,
      xpMargin,
    },
  };
}
