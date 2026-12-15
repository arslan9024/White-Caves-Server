/**
 * AEG-047: Compliance-Gated Progressive Unlock (Proof-of-Field Protocol)
 * Pure functional verification logic for 4-key property matching & tier quotas.
 * Adheres strictly to AEG-042 (< 350 lines) and AEG-043-P (Privacy Masking).
 */

export type HunterTierCode = 'HUNTER_PROBATION' | 'HUNTER_VERIFIED' | 'AGENT_PROMOTED';

export interface FourKeyInput {
  dewaPremiseNo: string;
  unitNumber: string;
  clusterName: string;
  clusterNumber: string;
}

export interface HunterPropertyRecord {
  id: string;
  dewaPremiseNo: string | null;
  unitNumber: string | null;
  clusterName: string | null;
  clusterNumber: string | null;
  ownerName: string | null;
  ownerMobile: string | null;
  occupancyStatus: string | null;
}

export interface FourKeyMatchResult {
  verified: boolean;
  failedFields: Array<'dewa' | 'unit' | 'clusterName' | 'clusterNumber'>;
  payload: {
    propertyId: string;
    ownerName: string | null;
    ownerMobile: string | null;
    occupancyStatus: string | null;
    compliancePointsAwarded: number;
  } | null;
}

export const HUNTER_TIER_QUOTAS: Record<HunterTierCode, number> = {
  HUNTER_PROBATION: 5,
  HUNTER_VERIFIED: 20,
  AGENT_PROMOTED: 50,
};

export const HUNTER_MAX_CONSECUTIVE_STRIKES = 3;
export const HUNTER_COOLDOWN_MS = 2 * 60 * 60 * 1000; // 2 hours
export const HUNTER_COMPLIANCE_POINTS_PER_MATCH = 10;

export const normalizeFourKeyStr = (val: unknown): string =>
  String(val ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

export function evaluateFourKeyMatch(
  input: FourKeyInput,
  dbRecord: HunterPropertyRecord
): FourKeyMatchResult {
  const checks = {
    dewa:
      normalizeFourKeyStr(input.dewaPremiseNo) !== '' &&
      normalizeFourKeyStr(input.dewaPremiseNo) === normalizeFourKeyStr(dbRecord.dewaPremiseNo),
    unit:
      normalizeFourKeyStr(input.unitNumber) !== '' &&
      normalizeFourKeyStr(input.unitNumber) === normalizeFourKeyStr(dbRecord.unitNumber),
    clusterName:
      normalizeFourKeyStr(input.clusterName) !== '' &&
      normalizeFourKeyStr(input.clusterName) === normalizeFourKeyStr(dbRecord.clusterName),
    clusterNumber:
      normalizeFourKeyStr(input.clusterNumber) !== '' &&
      normalizeFourKeyStr(input.clusterNumber) === normalizeFourKeyStr(dbRecord.clusterNumber),
  };

  const isExactMatch =
    checks.dewa && checks.unit && checks.clusterName && checks.clusterNumber;

  const failedFields = (
    Object.keys(checks) as Array<'dewa' | 'unit' | 'clusterName' | 'clusterNumber'>
  ).filter((k) => !checks[k]);

  // AEG-043-P: Only expose ownerMobile and ownerName when all 4 keys match 100%
  return {
    verified: isExactMatch,
    failedFields,
    payload: isExactMatch
      ? {
          propertyId: dbRecord.id,
          ownerName: dbRecord.ownerName,
          ownerMobile: dbRecord.ownerMobile,
          occupancyStatus: dbRecord.occupancyStatus,
          compliancePointsAwarded: HUNTER_COMPLIANCE_POINTS_PER_MATCH,
        }
      : null,
  };
}

export function getDailyQuotaForTier(tier: HunterTierCode): number {
  return HUNTER_TIER_QUOTAS[tier] ?? HUNTER_TIER_QUOTAS.HUNTER_PROBATION;
}

export function isHunterInCooldown(
  consecutiveStrikes: number,
  lastStrikeAtMs: number | null,
  nowMs: number = Date.now()
): boolean {
  if (consecutiveStrikes < HUNTER_MAX_CONSECUTIVE_STRIKES || lastStrikeAtMs === null) {
    return false;
  }
  return nowMs - lastStrikeAtMs < HUNTER_COOLDOWN_MS;
}

export function computeNextHunterTier(
  verifiedCount: number,
  closedDealsCount: number
): HunterTierCode {
  if (closedDealsCount >= 1) {
    return 'AGENT_PROMOTED';
  }
  if (verifiedCount >= 10) {
    return 'HUNTER_VERIFIED';
  }
  return 'HUNTER_PROBATION';
}
