/**
 * AEGIS V6.0 — Captain 5-Key Inventory Unlocker & Deal Routing (Pure FP)
 * Adheres strictly to AEG-042 (< 350 lines) and AEG-043-P (Fail-Closed Privacy).
 */

import { HUNTER_COMPENSATION_CONFIG } from '../compliance/hunterXpMath.fp.js';
import {
  FLOOR_6_SUPERVISORS,
  normalizeBusinessActivity,
} from '../../../shared/contracts/salesActivity.constants.js';
import type {
  BusinessActivity,
  FloorSupervisorBinding,
  SalesBusinessActivity,
} from '../../../shared/contracts/salesActivity.types.js';

export interface FiveKeyInput {
  dewaPremiseNo: string;
  unitNumber: string;
  clusterName: string;
  clusterNumber: string;
  municipalityOrRegNo: string;
}

export interface FiveKeyPropertyRecord {
  id: string;
  dewaPremiseNo: string | null;
  unitNumber: string | null;
  clusterName: string | null;
  clusterNumber: string | null;
  municipalityNo: string | null;
  registrationNo: string | null;
  ownerMobile: string | null;
  occupancyStatus: string | null;
}

export interface FiveKeyMatchResult {
  verified: boolean;
  error?: 'FIVE_KEY_VERIFICATION_FAILED';
  payload: {
    propertyId: string;
    unitNumber: string | null;
    clusterName: string | null;
    clusterNumber: string | null;
    occupancyStatus: string | null;
    ownerMobile: string | null;
    xpAwarded: number;
  } | null;
}

export type CaptainLeadAvailability =
  | 'VACANT'
  | 'AVAILABLE_FOR_RENT'
  | 'AVAILABLE_FOR_SALE'
  | 'AVAILABLE_IN_FUTURE'
  | 'BOTH'
  | 'NOT_AVAILABLE';

export interface DealRoutingDecision {
  supervisorCode: 'SUP-LS' | 'SUP-SL' | null;
  amgrCode: 'AMGR-LS' | 'AMGR-SL' | null;
  supervisorName: 'Daisy' | 'Sales Supervisor' | null;
  dealType: 'lease' | 'sale' | 'dual' | null;
  nextTemperature: 'WARM' | 'COLD';
  incrementWarmKpi: boolean;
}

export const CAPTAIN_COMPENSATION_CONSTANTS = {
  actingSplit: 0.5,
  targetSplit: 0.7,
  monthlyTargetAed: 10000,
  annualTargetAed: 120000,
  minSquadSize: 3,
  maxSquadSize: 9,
} as const;

export const normalizeFiveKeyStr = (val: unknown): string =>
  String(val ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

/**
 * AEG-043-P: Fail-closed 5-key verification.
 * Never leaks which specific field mismatched or any owner data on failure.
 */
export function evaluateFiveKeyMatch(
  input: FiveKeyInput,
  dbRecord: FiveKeyPropertyRecord,
): FiveKeyMatchResult {
  const dewaOk =
    normalizeFiveKeyStr(input.dewaPremiseNo) !== '' &&
    normalizeFiveKeyStr(input.dewaPremiseNo) === normalizeFiveKeyStr(dbRecord.dewaPremiseNo);
  const unitOk =
    normalizeFiveKeyStr(input.unitNumber) !== '' &&
    normalizeFiveKeyStr(input.unitNumber) === normalizeFiveKeyStr(dbRecord.unitNumber);
  const clusterNameOk =
    normalizeFiveKeyStr(input.clusterName) !== '' &&
    normalizeFiveKeyStr(input.clusterName) === normalizeFiveKeyStr(dbRecord.clusterName);
  const clusterNumberOk =
    normalizeFiveKeyStr(input.clusterNumber) !== '' &&
    normalizeFiveKeyStr(input.clusterNumber) === normalizeFiveKeyStr(dbRecord.clusterNumber);

  const inputMuni = normalizeFiveKeyStr(input.municipalityOrRegNo);
  const muniOk =
    inputMuni !== '' &&
    (inputMuni === normalizeFiveKeyStr(dbRecord.municipalityNo) ||
      inputMuni === normalizeFiveKeyStr(dbRecord.registrationNo));

  const isExactMatch = dewaOk && unitOk && clusterNameOk && clusterNumberOk && muniOk;

  if (!isExactMatch) {
    return {
      verified: false,
      error: 'FIVE_KEY_VERIFICATION_FAILED',
      payload: null,
    };
  }

  return {
    verified: true,
    payload: {
      propertyId: dbRecord.id,
      unitNumber: dbRecord.unitNumber,
      clusterName: dbRecord.clusterName,
      clusterNumber: dbRecord.clusterNumber,
      occupancyStatus: dbRecord.occupancyStatus,
      ownerMobile: dbRecord.ownerMobile,
      xpAwarded: HUNTER_COMPENSATION_CONFIG.xpWeights.exactFourKeyVerification,
    },
  };
}

export function resolveDealRouting(availability: CaptainLeadAvailability): DealRoutingDecision {
  switch (availability) {
    case 'VACANT':
    case 'AVAILABLE_FOR_RENT':
      return {
        supervisorCode: 'SUP-LS',
        amgrCode: 'AMGR-LS',
        supervisorName: 'Daisy',
        dealType: 'lease',
        nextTemperature: 'WARM',
        incrementWarmKpi: true,
      };
    case 'AVAILABLE_IN_FUTURE':
      return {
        supervisorCode: null,
        amgrCode: null,
        supervisorName: null,
        dealType: null,
        nextTemperature: 'WARM',
        incrementWarmKpi: false,
      };
    case 'AVAILABLE_FOR_SALE':
      return {
        supervisorCode: 'SUP-SL',
        amgrCode: 'AMGR-SL',
        supervisorName: 'Sales Supervisor',
        dealType: 'sale',
        nextTemperature: 'WARM',
        incrementWarmKpi: true,
      };
    case 'BOTH':
      return {
        supervisorCode: 'SUP-LS',
        amgrCode: 'AMGR-LS',
        supervisorName: 'Daisy',
        dealType: 'dual',
        nextTemperature: 'WARM',
        incrementWarmKpi: true,
      };
    case 'NOT_AVAILABLE':
    default:
      return {
        supervisorCode: null,
        amgrCode: null,
        supervisorName: null,
        dealType: null,
        nextTemperature: 'COLD',
        incrementWarmKpi: false,
      };
  }
}

export function computeCaptainPromotionProgress(
  squadCount: number,
  monthlyCommissionAed: number,
) {
  const safeSquad = Math.max(0, squadCount);
  const safeComm = Math.max(0, monthlyCommissionAed);
  const squadProgressPct = Math.min(100, Math.round((safeSquad / CAPTAIN_COMPENSATION_CONSTANTS.minSquadSize) * 100));
  const commissionProgressPct = Math.min(100, Math.round((safeComm / CAPTAIN_COMPENSATION_CONSTANTS.monthlyTargetAed) * 100));
  const isSquadCaptainEligible =
    safeSquad >= CAPTAIN_COMPENSATION_CONSTANTS.minSquadSize &&
    safeComm >= CAPTAIN_COMPENSATION_CONSTANTS.monthlyTargetAed;

  return {
    isSquadCaptainEligible,
    squadCount: safeSquad,
    minSquadSize: CAPTAIN_COMPENSATION_CONSTANTS.minSquadSize,
    maxSquadSize: CAPTAIN_COMPENSATION_CONSTANTS.maxSquadSize,
    squadProgressPct,
    monthlyCommissionAed: safeComm,
    monthlyTargetAed: CAPTAIN_COMPENSATION_CONSTANTS.monthlyTargetAed,
    annualTargetAed: CAPTAIN_COMPENSATION_CONSTANTS.annualTargetAed,
    commissionProgressPct,
    currentSplit: isSquadCaptainEligible
      ? CAPTAIN_COMPENSATION_CONSTANTS.targetSplit
      : CAPTAIN_COMPENSATION_CONSTANTS.actingSplit,
    targetSplit: CAPTAIN_COMPENSATION_CONSTANTS.targetSplit,
  };
}

export interface SalesActivityRoutingDecision {
  readonly resolved: boolean;
  readonly activity: BusinessActivity | null;
  readonly binding: FloorSupervisorBinding | null;
  readonly requiresTrusteeGate: boolean;
}

export function resolveSalesActivityRouting(
  rawActivity: BusinessActivity | SalesBusinessActivity | string | null | undefined,
): SalesActivityRoutingDecision {
  const normalized = normalizeBusinessActivity(rawActivity);
  if (!normalized) {
    return {
      resolved: false,
      activity: null,
      binding: null,
      requiresTrusteeGate: false,
    };
  }

  const binding = FLOOR_6_SUPERVISORS[normalized];
  return {
    resolved: true,
    activity: normalized,
    binding,
    requiresTrusteeGate: binding.requiresTrusteeGate,
  };
}
