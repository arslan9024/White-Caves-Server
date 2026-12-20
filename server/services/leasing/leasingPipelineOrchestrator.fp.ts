/**
 * leasingPipelineOrchestrator.fp.ts — Pure FP Orchestrator (AEG-042 / AEG-046)
 *
 * Stateless statutory gate validation and leasing calculations for Stage 1 -> Stage 8.
 * Zero I/O, zero mutation, zero hardcoded magic numbers.
 */

import {
  LEASING_COMMISSION_RULES,
  LEASING_SECURITY_DEPOSIT_RATES,
} from './leasingPipeline.constants';
import type {
  DepositCalculationInput,
  DepositCalculationResult,
  LeadTemperatureStage,
  LeasingGateInput,
  LeasingGateResult,
  WhatsappDeliveryState,
} from './leasingPipeline.types';

/**
 * Calculate UAE standard security deposit (5% unfurnished, 10% furnished).
 */
export function calculateSecurityDeposit(
  input: DepositCalculationInput,
): DepositCalculationResult {
  const rate = input.furnished
    ? LEASING_SECURITY_DEPOSIT_RATES.FURNISHED_PCT
    : LEASING_SECURITY_DEPOSIT_RATES.UNFURNISHED_PCT;

  return {
    depositPercent: rate * 100,
    securityDepositAed: Number((input.annualRentAed * rate).toFixed(2)),
  };
}

/**
 * Calculate Dubai leasing commission (5% or AED 5,000 minimum) + 5% UAE VAT.
 */
export function calculateLeasingCommission(annualRentAed: number): {
  grossCommissionAed: number;
  vatAmountAed: number;
  netTotalPayableAed: number;
} {
  const pctCommission = annualRentAed * LEASING_COMMISSION_RULES.STANDARD_PCT;
  const grossCommissionAed = Number(
    Math.max(pctCommission, LEASING_COMMISSION_RULES.MINIMUM_COMMISSION_AED).toFixed(2),
  );
  const vatAmountAed = Number(
    (grossCommissionAed * LEASING_COMMISSION_RULES.UAE_VAT_PCT).toFixed(2),
  );
  const netTotalPayableAed = Number((grossCommissionAed + vatAmountAed).toFixed(2));

  return { grossCommissionAed, vatAmountAed, netTotalPayableAed };
}

/**
 * Derive next lead temperature based on WhatsApp delivery/blue-tick state.
 */
export function promoteLeadTemperature(
  current: LeadTemperatureStage,
  deliveryState: WhatsappDeliveryState,
): LeadTemperatureStage {
  if (deliveryState !== 'READ_BLUE_TICKS') return current;
  if (current === 'ICE_COLD') return 'COLD';
  if (current === 'COLD') return 'WARM';
  return current;
}

/**
 * Evaluate Stage 1-2 Publishing Gate: Title Deed + valid Trakheesi Permit + QR + Privacy Mask.
 */
export function evaluatePublishGate(
  input: LeasingGateInput,
  now: Date = new Date(Date.now()),
): LeasingGateResult {
  const blockers: string[] = [];

  if (!input.titleDeedNo || !input.titleDeedVerifiedAt) {
    blockers.push('TITLE_DEED_VERIFICATION_REQUIRED');
  }
  if (!input.trakheesiPermitNo) {
    blockers.push('TRAKHEESI_PERMIT_REQUIRED');
  }
  if (input.trakheesiExpiryDate) {
    const expiry = new Date(input.trakheesiExpiryDate);
    if (expiry.getTime() <= now.getTime()) {
      blockers.push('TRAKHEESI_PERMIT_EXPIRED');
    }
  } else {
    blockers.push('TRAKHEESI_EXPIRY_REQUIRED');
  }
  if (!input.trakheesiQrCodeUrl) {
    blockers.push('TRAKHEESI_QR_CODE_REQUIRED');
  }
  if (input.isMasked === false) {
    blockers.push('PRIVACY_MASKING_REQUIRED');
  }

  return { passed: blockers.length === 0, stage: 2, blockers };
}

/**
 * Evaluate Stage 6 Dual-Party Offer Approval Gate before Tenancy Contract generation.
 */
export function evaluateOfferApprovalGate(
  input: LeasingGateInput,
): LeasingGateResult {
  const blockers: string[] = [];

  if (!input.tenantApprovedAt) {
    blockers.push('TENANT_APPROVAL_REQUIRED');
  }
  if (!input.landlordApprovedAt) {
    blockers.push('LANDLORD_APPROVAL_REQUIRED');
  }

  return { passed: blockers.length === 0, stage: 6, blockers };
}

/**
 * Evaluate Stage 7 Handover Gate: Ejari + DEWA activation required prior to key handover.
 */
export function evaluateKeyHandoverGate(
  input: LeasingGateInput,
): LeasingGateResult {
  const blockers: string[] = [];

  if (!input.ejariNumber) {
    blockers.push('EJARI_REGISTRATION_REQUIRED');
  }
  if (!input.dewaActivationNumber) {
    blockers.push('DEWA_ACTIVATION_REQUIRED');
  }

  return { passed: blockers.length === 0, stage: 7, blockers };
}

/**
 * Evaluate Stage 8 FTA Compliance Gate: Sequential Invoice Number + Company TRN.
 */
export function evaluateFtaInvoiceGate(
  input: LeasingGateInput,
): LeasingGateResult {
  const blockers: string[] = [];

  if (!input.invoiceNumber) {
    blockers.push('TAX_INVOICE_NUMBER_REQUIRED');
  }
  if (!input.companyTrnNumber) {
    blockers.push('COMPANY_TRN_REQUIRED');
  }

  return { passed: blockers.length === 0, stage: 8, blockers };
}
