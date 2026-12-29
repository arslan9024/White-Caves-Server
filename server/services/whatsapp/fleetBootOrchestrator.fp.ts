/**
 * fleetBootOrchestrator.fp.ts — Pure functional helpers for FleetBootOrchestratorService
 * AEG-042 (<350 lines) | AEG-046 (Pure FP) | AEG-043-P
 */

import {
  isReservedUnderReviewDigits,
  isSovereignMasterPhone,
  maskMsisdnAeg043p,
  normalizePhoneDigits,
} from './fleet/fleetCanonicalIndex.fp.js';
import { isSimUnderReview } from './fleet/fleetTelemetryPayload.fp.js';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';
import type {
  FleetBootProgressEvent,
  FleetBootSimEntry,
  FleetBootStage,
} from './fleetBootOrchestrator.types.js';

export const NON_SIM_CONTROL_IDS = new Set(['linda-broadcast', 'linda-outreach-control']);

export function resolveBootPhoneDigits(
  sim: Pick<FleetBootSimEntry, 'phoneDigits' | 'phoneNumber' | 'isPrimaryMaster' | 'role'>,
): string | null {
  const fromPhone = sim.phoneNumber ? normalizePhoneDigits(sim.phoneNumber) : null;
  if (fromPhone) return fromPhone;
  const fromDigits = sim.phoneDigits ? normalizePhoneDigits(sim.phoneDigits) : null;
  if (fromDigits) return fromDigits;
  if (
    sim.isPrimaryMaster ||
    sim.role?.toUpperCase() === 'MASTER' ||
    isSovereignMasterPhone(sim.phoneNumber ?? sim.phoneDigits)
  ) {
    return FLEET_MASTER_PHONE_DIGITS;
  }
  return null;
}

export function isBootEntryUnderReview(
  sim: Pick<FleetBootSimEntry, 'phoneDigits' | 'phoneNumber' | 'underReview' | 'status'>,
  checkPolicyUnderReview: (identifier: string) => boolean,
): boolean {
  const key = sim.phoneNumber || sim.phoneDigits;
  return Boolean(
    sim.underReview ||
      sim.status === 'UNDER_REVIEW' ||
      isReservedUnderReviewDigits(key) ||
      isSimUnderReview(key) ||
      checkPolicyUnderReview(key),
  );
}

export function buildBootProgressEvent(
  sim: FleetBootSimEntry,
  stage: FleetBootStage,
  attempt: number,
  detail: string | undefined,
  timestamp: string,
): FleetBootProgressEvent {
  const phoneDigits = resolveBootPhoneDigits(sim) ?? sim.phoneDigits;
  const maskedPhone = maskMsisdnAeg043p(sim.phoneNumber || phoneDigits);
  return {
    phoneDigits,
    maskedPhone,
    stage,
    isPrimaryMaster: Boolean(sim.isPrimaryMaster || sim.role?.toUpperCase() === 'MASTER'),
    attempt,
    detail,
    timestamp,
  };
}
