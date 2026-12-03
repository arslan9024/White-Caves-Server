/**
 * commissionSplit.fp.ts — Pure FP module (AEG-046)
 *
 * Canonical single source of truth for UAE brokerage commission splits:
 * - External co-broker Form I split (default 50/50) with 5% FTA VAT reserve
 * - Internal agent-vs-house split with tiered percentages & referral deductions
 * Stateless — zero I/O, zero side effects.
 */

import { calculateVatAmount, roundFils } from './ftaVat.fp.js';

export interface CommissionSplitResult {
  totalCommissionAed: number;
  partnerSplitRatio: number;
  internalSplitRatio: number;
  partnerShareAed: number;
  internalShareAed: number;
  statutoryVatAed: number;
  netCompanyAed: number;
}

export interface InternalCommissionSplitInput {
  readonly grossCommissionAed: number;
  readonly agentSplitRatio: number; // e.g. 0.50 for 50%, 0.65 for 65%
  readonly referralFeeRatio?: number; // optional referral cut deducted off top (0..0.5)
  readonly vatExempt?: boolean;
}

export interface InternalCommissionSplitBreakdown {
  readonly grossCommissionAed: number;
  readonly referralFeeAed: number;
  readonly distributableCommissionAed: number;
  readonly agentShareAed: number;
  readonly houseShareAed: number;
  readonly vatOnGrossAed: number;
  readonly totalClientPayableAed: number;
}

/**
 * Co-broker Form I commission split (default 50/50 partner vs White Caves)
 * with statutory 5% UAE FTA VAT reserve on the internal brokerage share.
 */
export function calculateCoBrokeSplit(
  totalCommissionAed: number,
  partnerSplitRatio = 0.5
): CommissionSplitResult {
  const validTotal = Math.max(0, Number(totalCommissionAed) || 0);
  const ratio = Math.min(1, Math.max(0, partnerSplitRatio));
  const partnerShareAed = roundFils(validTotal * ratio);
  const internalShareAed = roundFils(validTotal - partnerShareAed);
  const statutoryVatAed = calculateVatAmount(internalShareAed, false);
  const netCompanyAed = roundFils(internalShareAed - statutoryVatAed);

  return {
    totalCommissionAed: validTotal,
    partnerSplitRatio: ratio,
    internalSplitRatio: roundFils(1 - ratio),
    partnerShareAed,
    internalShareAed,
    statutoryVatAed,
    netCompanyAed,
  };
}

/**
 * Internal brokerage deal commission split (referral deduction -> agent/house split + 5% VAT).
 */
export function calculateInternalCommissionSplit(
  input: InternalCommissionSplitInput
): InternalCommissionSplitBreakdown {
  const gross = roundFils(Math.max(0, Number(input.grossCommissionAed) || 0));
  const referralRatio = Math.min(0.5, Math.max(0, input.referralFeeRatio ?? 0));
  const agentRatio = Math.min(1, Math.max(0, input.agentSplitRatio));

  const referralFeeAed = roundFils(gross * referralRatio);
  const distributableCommissionAed = roundFils(gross - referralFeeAed);
  const agentShareAed = roundFils(distributableCommissionAed * agentRatio);
  const houseShareAed = roundFils(distributableCommissionAed - agentShareAed);
  const vatOnGrossAed = calculateVatAmount(gross, Boolean(input.vatExempt));

  return {
    grossCommissionAed: gross,
    referralFeeAed,
    distributableCommissionAed,
    agentShareAed,
    houseShareAed,
    vatOnGrossAed,
    totalClientPayableAed: roundFils(gross + vatOnGrossAed),
  };
}

/**
 * Standard Dubai residential leasing agency commission (5% of annual rent, minimum AED 5,000) + 5% VAT.
 */
export function calculateResidentialLeaseAgencyFee(
  annualRentAed: number,
  minimumFeeAed = 5000
): {
  readonly agencyFeeAed: number;
  readonly vatAed: number;
  readonly totalWithVatAed: number;
} {
  const validRent = Math.max(0, Number(annualRentAed) || 0);
  const agencyFeeAed = validRent > 0 ? Math.max(minimumFeeAed, Math.round(validRent * 0.05)) : 0;
  const vatAed = calculateVatAmount(agencyFeeAed, false);
  return {
    agencyFeeAed,
    vatAed,
    totalWithVatAed: roundFils(agencyFeeAed + vatAed),
  };
}
