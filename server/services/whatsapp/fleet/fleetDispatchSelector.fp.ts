/**
 * fleetDispatchSelector.fp.ts — Pure quota-, probation-, and GST-curfew-aware
 * SIM dispatch selection with lowest-utilization ranking and reservation slot.
 * AEG-042 (<350 lines) | AEG-046 (pure *.fp.ts) | AEG-043-P (masked IDs)
 */

import { isWithinGstCurfew, type PacingMode } from './fleetPacingProbation.fp.js';

export const DEFAULT_RESERVATION_TTL_MS = 15_000;

export interface DispatchSimCandidate {
  readonly phoneDigits: string;
  readonly maskedPhone?: string;
  readonly status?: string;
  readonly isPrimary?: boolean;
  readonly pacingMode: PacingMode;
  readonly sentToday: number;
  readonly dailyLimit: number;
  readonly nextEligibleAtMs: number;
}

export type DispatchBlockReason =
  | 'CURFEW_ACTIVE'
  | 'ALL_QUOTA_EXHAUSTED'
  | 'ALL_COOLDOWN_ACTIVE'
  | 'NO_ELIGIBLE_SIM';

export type DispatchSelectionResult<T extends DispatchSimCandidate = DispatchSimCandidate> =
  | {
      readonly ok: true;
      readonly sim: T;
      readonly utilization: number;
      readonly reservationToken: string;
      readonly reservedUntilMs: number;
    }
  | {
      readonly ok: false;
      readonly reason: DispatchBlockReason;
      readonly earliestNextEligibleAtMs: number | null;
    };

export function selectHealthyDispatchSim<T extends DispatchSimCandidate>(
  candidates: readonly T[],
  nowMs: number = Date.now(),
  reservationTtlMs: number = DEFAULT_RESERVATION_TTL_MS,
): DispatchSelectionResult<T> {
  const curfew = isWithinGstCurfew(nowMs);
  if (curfew.curfewActive) {
    return {
      ok: false,
      reason: 'CURFEW_ACTIVE',
      earliestNextEligibleAtMs: null,
    };
  }

  const nonReview = candidates.filter(
    (c) =>
      c.pacingMode !== 'UNDER_REVIEW' &&
      c.status !== 'UNDER_REVIEW' &&
      c.dailyLimit > 0 &&
      (c.status === undefined || c.status === 'READY'),
  );

  if (nonReview.length === 0) {
    return {
      ok: false,
      reason: 'NO_ELIGIBLE_SIM',
      earliestNextEligibleAtMs: null,
    };
  }

  const withQuota = nonReview.filter((c) => c.sentToday < c.dailyLimit);
  if (withQuota.length === 0) {
    return {
      ok: false,
      reason: 'ALL_QUOTA_EXHAUSTED',
      earliestNextEligibleAtMs: null,
    };
  }

  const eligible = withQuota.filter((c) => nowMs >= c.nextEligibleAtMs);
  if (eligible.length === 0) {
    const earliest = withQuota.reduce(
      (min, c) => (c.nextEligibleAtMs < min ? c.nextEligibleAtMs : min),
      withQuota[0].nextEligibleAtMs,
    );
    return {
      ok: false,
      reason: 'ALL_COOLDOWN_ACTIVE',
      earliestNextEligibleAtMs: earliest,
    };
  }

  const ranked = [...eligible].sort((a, b) => {
    const primaryA = a.isPrimary ? 1 : 0;
    const primaryB = b.isPrimary ? 1 : 0;
    if (primaryA !== primaryB) return primaryA - primaryB;
    const utilA = a.sentToday / a.dailyLimit;
    const utilB = b.sentToday / b.dailyLimit;
    if (utilA !== utilB) return utilA - utilB;
    return a.nextEligibleAtMs - b.nextEligibleAtMs;
  });

  const chosen = ranked[0];
  return {
    ok: true,
    sim: chosen,
    utilization: chosen.sentToday / chosen.dailyLimit,
    reservationToken: `res_${chosen.phoneDigits}_${nowMs}`,
    reservedUntilMs: nowMs + reservationTtlMs,
  };
}

/**
 * Atomically selects a healthy SIM and records its reservation in `reservations`
 * so concurrent schedulers cannot double-dispatch the same SIM.
 */
export function reserveHealthyDispatchSim<T extends DispatchSimCandidate>(
  candidates: readonly T[],
  reservations: Map<string, number>,
  nowMs: number = Date.now(),
  reservationTtlMs: number = DEFAULT_RESERVATION_TTL_MS,
): DispatchSelectionResult<T> {
  const effectiveCandidates = candidates.map((c) => ({
    ...c,
    nextEligibleAtMs: Math.max(c.nextEligibleAtMs, reservations.get(c.phoneDigits) ?? 0),
  }));
  const result = selectHealthyDispatchSim(effectiveCandidates, nowMs, reservationTtlMs);
  if (result.ok) {
    reservations.set(result.sim.phoneDigits, result.reservedUntilMs);
  }
  return result;
}
