/**
 * salesPipelineOrchestrator.fp.ts — Pure FP Orchestrator (AEG-042 / AEG-046)
 *
 * Stateless Dubai DLD/RERA/FTA statutory gate validation and fee calculations
 * for Business Activity #1 (Off-Plan & Secondary Sales).
 */

import { DUBAI_SALES_STATUTORY_RATES } from './salesPipeline.constants';
import type {
  SalesFeeBreakdown,
  SalesGateInput,
  SalesGateResult,
} from './salesPipeline.types';

/**
 * Calculate Dubai DLD 4% transfer fee, Trustee fee + 5% VAT, 10% MOU deposit,
 * and standard 2% brokerage commission + 5% UAE VAT.
 */
export function calculateDubaiSalesFees(
  salePriceAed: number,
  commissionRatePct: number = DUBAI_SALES_STATUTORY_RATES.STANDARD_SALES_COMMISSION_PCT,
): SalesFeeBreakdown {
  const dldTransferFeeAed = Number(
    (salePriceAed * DUBAI_SALES_STATUTORY_RATES.DLD_TRANSFER_FEE_PCT).toFixed(2),
  );
  const trusteeFeeAed =
    salePriceAed >= DUBAI_SALES_STATUTORY_RATES.TRUSTEE_FEE_THRESHOLD_AED
      ? DUBAI_SALES_STATUTORY_RATES.TRUSTEE_FEE_HIGH_AED
      : DUBAI_SALES_STATUTORY_RATES.TRUSTEE_FEE_LOW_AED;
  const trusteeVatAed = Number(
    (trusteeFeeAed * DUBAI_SALES_STATUTORY_RATES.UAE_VAT_PCT).toFixed(2),
  );
  const mouDepositAed = Number(
    (salePriceAed * DUBAI_SALES_STATUTORY_RATES.MOU_DEPOSIT_PCT).toFixed(2),
  );
  const grossCommissionAed = Number((salePriceAed * commissionRatePct).toFixed(2));
  const commissionVatAed = Number(
    (grossCommissionAed * DUBAI_SALES_STATUTORY_RATES.UAE_VAT_PCT).toFixed(2),
  );
  const totalCommissionPayableAed = Number(
    (grossCommissionAed + commissionVatAed).toFixed(2),
  );

  return {
    salePriceAed,
    dldTransferFeeAed,
    trusteeFeeAed,
    trusteeVatAed,
    mouDepositAed,
    grossCommissionAed,
    commissionVatAed,
    totalCommissionPayableAed,
  };
}

/**
 * Secondary Sales Gate: Form F (MOU) + 10% Deposit required before Developer NOC.
 */
export function evaluateSecondaryMouGate(input: SalesGateInput): SalesGateResult {
  const blockers: string[] = [];
  if (!input.formASigned) blockers.push('FORM_A_SELLER_MANDATE_REQUIRED');
  if (!input.formBSigned) blockers.push('FORM_B_BUYER_MANDATE_REQUIRED');
  if (!input.formFSigned) blockers.push('FORM_F_MOU_REQUIRED');
  if (!input.mouDepositCleared) blockers.push('TEN_PERCENT_MOU_DEPOSIT_REQUIRED');

  return { passed: blockers.length === 0, stage: 'FORM_F_MOU_DEPOSIT', blockers };
}

/**
 * Secondary Sales Gate: Developer NOC required prior to DLD Trustee transfer.
 */
export function evaluateTrusteeTransferGate(input: SalesGateInput): SalesGateResult {
  const blockers: string[] = [];
  if (!input.developerNocNumber) blockers.push('DEVELOPER_NOC_REQUIRED');
  if (!input.dldTransferReceiptNo) blockers.push('DLD_TRANSFER_RECEIPT_REQUIRED');

  return { passed: blockers.length === 0, stage: 'DLD_TRUSTEE_TRANSFER', blockers };
}

/**
 * Off-Plan Sales Gate: RERA Escrow Account + SPA + Oqood Registration.
 */
export function evaluateOffPlanOqoodGate(input: SalesGateInput): SalesGateResult {
  const blockers: string[] = [];
  if (!input.reraEscrowAccountNo) blockers.push('RERA_ESCROW_ACCOUNT_REQUIRED');
  if (!input.spaSigned) blockers.push('SPA_SIGNATURE_REQUIRED');
  if (!input.oqoodCertificateNo) blockers.push('OQOOD_REGISTRATION_REQUIRED');

  return { passed: blockers.length === 0, stage: 'SPA_OQOOD_REGISTRATION', blockers };
}
