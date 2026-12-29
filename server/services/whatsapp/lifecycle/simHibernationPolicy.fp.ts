/**
 * @file server/services/whatsapp/lifecycle/simHibernationPolicy.fp.ts
 * @description Pure FP policy for "Single Master + On-Demand SIMs" hibernation.
 * Keeps session-master active 24/7 while allowing idle secondary SIMs to hibernate.
 * @governance AEG-042 (< 350 lines), AEG-046 (Pure FP), TURING-RETURN-STATUS-022
 */

export const DEFAULT_SIM_IDLE_HIBERNATE_MS = 10 * 60 * 1000;

export type HibernationReason =
  | 'MASTER_ALWAYS_ACTIVE'
  | 'NOT_READY'
  | 'RECENTLY_ACTIVE'
  | 'IDLE_THRESHOLD_EXCEEDED';

export interface SimHibernationInput {
  readonly isMaster: boolean;
  readonly status: string;
  readonly lastActivityAtMs: number;
  readonly nowMs: number;
  readonly idleThresholdMs?: number;
}

export interface SimHibernationDecision {
  readonly ok: true;
  readonly hibernate: boolean;
  readonly reason: HibernationReason;
  readonly idleMs: number;
}

/**
 * 1. Master SIM is never hibernated (always-on 24/7).
 * 2. Non-READY SIMs are skipped so pairing/initializing sessions are never interrupted.
 * 3. Secondary READY SIMs exceeding idleThresholdMs are marked for hibernation.
 */
export function evaluateSimHibernation(input: SimHibernationInput): SimHibernationDecision {
  const idleMs = Math.max(0, input.nowMs - input.lastActivityAtMs);
  const thresholdMs = input.idleThresholdMs ?? DEFAULT_SIM_IDLE_HIBERNATE_MS;

  if (input.isMaster) {
    return {
      ok: true,
      hibernate: false,
      reason: 'MASTER_ALWAYS_ACTIVE',
      idleMs,
    };
  }

  if (input.status !== 'READY') {
    return {
      ok: true,
      hibernate: false,
      reason: 'NOT_READY',
      idleMs,
    };
  }

  if (idleMs >= thresholdMs) {
    return {
      ok: true,
      hibernate: true,
      reason: 'IDLE_THRESHOLD_EXCEEDED',
      idleMs,
    };
  }

  return {
    ok: true,
    hibernate: false,
    reason: 'RECENTLY_ACTIVE',
    idleMs,
  };
}
