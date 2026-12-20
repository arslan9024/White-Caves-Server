/**
 * fleetDispatchMode.fp.ts — Pure FP Fleet Dispatch & Curfew Mode Resolver
 * Separates 24/7 WhatsApp connectivity (READY) from Asia/Dubai GST proactive
 * outreach curfew (08:00–20:00 GST, excluding 13:30–15:00 midday break).
 * AEG-042 (<350 lines) | AEG-046 (pure FP) | AEG-001 (strict TypeScript)
 */

import {
  evaluateLindaOutreachSchedule,
  type ScheduleGuardDecision,
} from '../campaigns/lindaOutreachScheduleGuard.fp.js';

export type FleetDispatchMode =
  | 'DISPATCHING'
  | 'STANDBY_CURFEW'
  | 'UNDER_REVIEW'
  | 'OFFLINE';

export interface FleetDispatchStatus {
  readonly mode: FleetDispatchMode;
  readonly isOutreachAllowed: boolean;
  readonly nextDispatchWindowIso: string;
  readonly nextDispatchWindowLabel: string;
  readonly reason: string;
}

const DUBAI_OFFSET_MS = 4 * 60 * 60 * 1000;

function formatNextWindowGstLabel(nextWindowIso: string): string {
  const ts = Date.parse(nextWindowIso);
  if (!Number.isFinite(ts)) return '08:00 GST';
  const dubai = new Date(ts + DUBAI_OFFSET_MS);
  const hh = String(dubai.getUTCHours()).padStart(2, '0');
  const mm = String(dubai.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm} GST`;
}

/**
 * Pure resolver mapping SIM readiness + review lock + Asia/Dubai GST clock
 * to the canonical fleet dispatch mode.
 */
export function resolveFleetDispatchMode(
  isReady: boolean,
  isUnderReview: boolean,
  nowDubaiGst: Date = new Date(Date.now()),
): FleetDispatchMode {
  if (isUnderReview) return 'UNDER_REVIEW';
  if (!isReady) return 'OFFLINE';
  const decision = evaluateLindaOutreachSchedule(nowDubaiGst);
  return decision.allowed ? 'DISPATCHING' : 'STANDBY_CURFEW';
}

/**
 * Rich pure resolver returning both dispatch mode and next GST dispatch window metadata.
 */
export function resolveFleetDispatchStatus(
  isReady: boolean,
  isUnderReview: boolean,
  nowDubaiGst: Date = new Date(Date.now()),
): FleetDispatchStatus {
  const decision: ScheduleGuardDecision = evaluateLindaOutreachSchedule(nowDubaiGst);
  const mode = resolveFleetDispatchMode(isReady, isUnderReview, nowDubaiGst);

  if (mode === 'UNDER_REVIEW') {
    return {
      mode,
      isOutreachAllowed: false,
      nextDispatchWindowIso: decision.nextWindowIso,
      nextDispatchWindowLabel: 'LOCKED',
      reason: 'SIM is UNDER_REVIEW (strictly read-only, zero pairing/dispatch)',
    };
  }

  if (mode === 'OFFLINE') {
    return {
      mode,
      isOutreachAllowed: false,
      nextDispatchWindowIso: decision.nextWindowIso,
      nextDispatchWindowLabel: formatNextWindowGstLabel(decision.nextWindowIso),
      reason: 'SIM is not READY',
    };
  }

  if (mode === 'STANDBY_CURFEW') {
    return {
      mode,
      isOutreachAllowed: false,
      nextDispatchWindowIso: decision.nextWindowIso,
      nextDispatchWindowLabel: formatNextWindowGstLabel(decision.nextWindowIso),
      reason: decision.reason,
    };
  }

  return {
    mode,
    isOutreachAllowed: true,
    nextDispatchWindowIso: decision.nextWindowIso,
    nextDispatchWindowLabel: 'ACTIVE',
    reason: decision.reason,
  };
}
