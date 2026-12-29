/**
 * candidateTrackGate.fp.ts — Pure FP Two-Track Probation & Training Gate (AEG-042)
 *
 * Enforces clear separation between:
 *   1. EXPERIENCED: Must close >= requiredDeals (default 1) within probation window.
 *   2. FRESHER: Must complete mandatory training modules before independent deal allocation.
 */

import type { CandidateTrack } from './jobOffer.types.js';

export interface GateEvaluationResult<T> {
  readonly ok: boolean;
  readonly status: string;
  readonly data?: T;
  readonly error?: string;
}

export interface ExperiencedProbationInput {
  readonly dealsClosedInProbation: number;
  readonly requiredDeals: number;
  readonly probationEndsAtIso: string;
  readonly nowIso: string;
}

export interface ExperiencedProbationStatus {
  readonly track: 'EXPERIENCED';
  readonly dealsClosedInProbation: number;
  readonly requiredDeals: number;
  readonly cleared: boolean;
}

export interface FresherTrainingInput {
  readonly completedModules: number;
  readonly totalRequiredModules: number;
}

export interface FresherTrainingStatus {
  readonly track: 'FRESHER';
  readonly completedModules: number;
  readonly totalRequiredModules: number;
  readonly cleared: boolean;
}

/**
 * 1.1 Evaluate EXPERIENCED candidate probation deal-closing gate.
 */
export function evaluateExperiencedProbationGate(
  input: ExperiencedProbationInput
): GateEvaluationResult<ExperiencedProbationStatus> {
  const required = Math.max(1, input.requiredDeals);
  const closed = Math.max(0, input.dealsClosedInProbation);

  if (closed >= required) {
    return {
      ok: true,
      status: 'PROBATION_PASSED',
      data: {
        track: 'EXPERIENCED',
        dealsClosedInProbation: closed,
        requiredDeals: required,
        cleared: true,
      },
    };
  }

  const endsAt = Date.parse(input.probationEndsAtIso);
  const now = Date.parse(input.nowIso);
  if (!Number.isNaN(endsAt) && !Number.isNaN(now) && now >= endsAt) {
    return {
      ok: false,
      status: 'PROBATION_FAILED_ZERO_DEALS',
      data: {
        track: 'EXPERIENCED',
        dealsClosedInProbation: closed,
        requiredDeals: required,
        cleared: false,
      },
      error: `Experienced candidate closed ${closed}/${required} required deals before probation ended.`,
    };
  }

  return {
    ok: true,
    status: 'PROBATION_IN_PROGRESS',
    data: {
      track: 'EXPERIENCED',
      dealsClosedInProbation: closed,
      requiredDeals: required,
      cleared: false,
    },
  };
}

/**
 * 1.2 Evaluate FRESHER candidate mandatory training gate.
 */
export function evaluateFresherTrainingGate(
  input: FresherTrainingInput
): GateEvaluationResult<FresherTrainingStatus> {
  const total = Math.max(1, input.totalRequiredModules);
  const completed = Math.max(0, input.completedModules);

  if (completed >= total) {
    return {
      ok: true,
      status: 'TRAINING_COMPLETED',
      data: {
        track: 'FRESHER',
        completedModules: completed,
        totalRequiredModules: total,
        cleared: true,
      },
    };
  }

  return {
    ok: false,
    status: 'TRAINING_IN_PROGRESS',
    data: {
      track: 'FRESHER',
      completedModules: completed,
      totalRequiredModules: total,
      cleared: false,
    },
    error: `Fresher candidate completed ${completed}/${total} mandatory training modules.`,
  };
}

/**
 * 1.3 Resolve canonical track label for UI and TMS tasks.
 */
export function getCandidateTrackGateLabel(track: CandidateTrack): string {
  return track === 'EXPERIENCED'
    ? 'EXPERIENCED — Deal-Closing Probation Gate'
    : 'FRESHER — Mandatory Training Gate';
}
