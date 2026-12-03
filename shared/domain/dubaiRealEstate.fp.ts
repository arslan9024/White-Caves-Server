/**
 * Shared Pure FP Dubai Real Estate Domain Logic (AEG-046 / AEG-043-P)
 * Single source of truth mirrored across Server, Frontend, and Web.
 */

export const UAE_FTA_VAT_RATE = 0.05 as const;

export const AEG_043_P_PRIVATE_FIELDS = [
  'doorNumber',
  'plotNumber',
  'sdNumber',
  'municipalityNo',
  'dewaPremiseNo',
  'landlordPhone',
  'landlordEmail',
  'landlordName',
  'ownerPhone',
  'ownerEmail',
  'ownerName',
] as const;

export type PrivatePropertyField = (typeof AEG_043_P_PRIVATE_FIELDS)[number];

export interface VatBreakdown {
  readonly subtotalAed: number;
  readonly vatAed: number;
  readonly totalAed: number;
}

export function calculateFtaVat(amountAed: number): VatBreakdown {
  const safe = Number.isFinite(amountAed) && amountAed > 0 ? amountAed : 0;
  const subtotalAed = Math.round(safe * 100) / 100;
  const vatAed = Math.round(subtotalAed * UAE_FTA_VAT_RATE * 100) / 100;
  const totalAed = Math.round((subtotalAed + vatAed) * 100) / 100;
  return { subtotalAed, vatAed, totalAed };
}

export interface ReraDecree43Result {
  readonly maxIncreasePct: number;
  readonly allowedIncreaseAed: number;
  readonly maxNewRentAed: number;
}

/**
 * Dubai RERA Decree No. 43 of 2013 rental increase cap calculation.
 */
export function calculateReraDecree43Increase(
  currentRentAed: number,
  reraIndexRentAed: number,
): ReraDecree43Result {
  if (currentRentAed <= 0 || reraIndexRentAed <= 0) {
    return { maxIncreasePct: 0, allowedIncreaseAed: 0, maxNewRentAed: Math.max(0, currentRentAed) };
  }
  const gapPct = ((reraIndexRentAed - currentRentAed) / reraIndexRentAed) * 100;
  let maxIncreasePct = 0;
  if (gapPct > 40) maxIncreasePct = 20;
  else if (gapPct > 30) maxIncreasePct = 15;
  else if (gapPct > 20) maxIncreasePct = 10;
  else if (gapPct > 10) maxIncreasePct = 5;

  const allowedIncreaseAed = Math.round((currentRentAed * maxIncreasePct) / 100);
  const maxNewRentAed = Math.round(currentRentAed + allowedIncreaseAed);
  return { maxIncreasePct, allowedIncreaseAed, maxNewRentAed };
}

export interface CommissionSplitResult {
  readonly totalAed: number;
  readonly agentShareAed: number;
  readonly brokerageShareAed: number;
}

export function calculateCommissionSplit(
  commissionAed: number,
  agentRatio = 0.6,
): CommissionSplitResult {
  const safeTotal = Number.isFinite(commissionAed) && commissionAed > 0 ? commissionAed : 0;
  const clampedRatio = Math.min(1, Math.max(0, agentRatio));
  const agentShareAed = Math.round(safeTotal * clampedRatio * 100) / 100;
  const brokerageShareAed = Math.round((safeTotal - agentShareAed) * 100) / 100;
  return { totalAed: Math.round(safeTotal * 100) / 100, agentShareAed, brokerageShareAed };
}

export function maskPrivatePropertyFields<T extends Record<string, unknown>>(
  record: T,
): Omit<T, PrivatePropertyField> {
  const clone: Record<string, unknown> = { ...record };
  for (const field of AEG_043_P_PRIVATE_FIELDS) {
    delete clone[field];
  }
  return clone as Omit<T, PrivatePropertyField>;
}

const PRIVATE_TEXT_PATTERNS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: 'doorNumber', pattern: /\b(?:door\s*(?:no|number|#)|villa\s*door)\s*[:#]?\s*[a-z0-9-]+/i },
  { label: 'plotNumber', pattern: /\bplot\s*(?:no|number|#)\s*[:#]?\s*[a-z0-9-]+/i },
  { label: 'sdNumber', pattern: /\bsd\s*(?:no|number|#)\s*[:#]?\s*[a-z0-9-]+/i },
  { label: 'municipalityNo', pattern: /\bmunicipality\s*(?:no|number|#)\s*[:#]?\s*[a-z0-9-]+/i },
  { label: 'dewaPremiseNo', pattern: /\bdewa\s*(?:premise|account)?\s*(?:no|number|#)\s*[:#]?\s*\d{6,}/i },
];

export function detectPrivateFieldLeaksInText(text: string): string[] {
  const hits: string[] = [];
  for (const { label, pattern } of PRIVATE_TEXT_PATTERNS) {
    if (pattern.test(text)) hits.push(label);
  }
  return hits;
}

export interface TenantMatchInput {
  readonly maxBudgetAed: number;
  readonly bedrooms?: number;
  readonly community?: string;
}

export interface UnitMatchInput {
  readonly annualRentAed: number;
  readonly bedrooms?: number;
  readonly community?: string;
}

export function scoreTenantUnitMatch(tenant: TenantMatchInput, unit: UnitMatchInput): number {
  let score = 0;
  if (tenant.maxBudgetAed > 0 && unit.annualRentAed > 0) {
    if (unit.annualRentAed <= tenant.maxBudgetAed) {
      score += 50;
    } else if (unit.annualRentAed <= tenant.maxBudgetAed * 1.1) {
      score += 25;
    }
  }
  if (tenant.bedrooms !== undefined && unit.bedrooms !== undefined && tenant.bedrooms === unit.bedrooms) {
    score += 25;
  }
  if (
    tenant.community &&
    unit.community &&
    tenant.community.trim().toLowerCase() === unit.community.trim().toLowerCase()
  ) {
    score += 25;
  }
  return Math.min(100, score);
}
