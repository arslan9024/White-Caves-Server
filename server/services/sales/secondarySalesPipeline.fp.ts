/**
 * @file server/services/sales/secondarySalesPipeline.fp.ts
 * @description Pure FP 8-stage Secondary Sales state machine, transition graph, and immutability guards.
 * @compliance AEG-042 (< 350 lines, zero hardcoded values), AEG-046 (Pure FP)
 */

import type { SalesBusinessActivity } from '../../../shared/contracts/salesActivity.types';
import {
  SECONDARY_SALES_STAGES,
  STAGE_NUMBER_BY_STAGE,
} from '../../../shared/contracts/secondarySales.constants';
import type {
  SecondarySaleStage,
  TrusteeGateEvaluation,
} from '../../../shared/contracts/secondarySales.types';

export interface SecondarySaleImmutabilityResult {
  readonly allowed: boolean;
  readonly httpStatus: 200 | 409;
  readonly code?: 'IMMUTABLE_COMPLETED_DEAL';
  readonly reason?: string;
}

export interface SecondarySaleTransitionInput {
  readonly currentStage: SecondarySaleStage;
  readonly targetStage: SecondarySaleStage;
  readonly businessActivity: SalesBusinessActivity;
  readonly completedAtIso?: string | null;
  readonly gateEvaluation: TrusteeGateEvaluation;
}

export type SecondarySaleTransitionValidation =
  | {
      readonly allowed: true;
      readonly httpStatus: 200;
      readonly fromStage: SecondarySaleStage;
      readonly toStage: SecondarySaleStage;
    }
  | {
      readonly allowed: false;
      readonly httpStatus: 409 | 422;
      readonly code:
        | 'IMMUTABLE_COMPLETED_DEAL'
        | 'INVALID_STAGE_TRANSITION'
        | 'TRUSTEE_GATE_OR_APPOINTMENT_BLOCKED'
        | 'STAGE_7_FINANCE_CLEARANCE_INCOMPLETE'
        | 'STAGE_8_COMPLETION_BLOCKED';
      readonly reason: string;
      readonly blockingErrors: readonly string[];
    };

export function getSecondarySaleStageNumber(
  stage: SecondarySaleStage,
): 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 {
  return STAGE_NUMBER_BY_STAGE[stage];
}

export function getNextSequentialStage(
  currentStage: SecondarySaleStage,
): SecondarySaleStage | null {
  const idx = SECONDARY_SALES_STAGES.findIndex((item) => item.stage === currentStage);
  if (idx < 0 || idx >= SECONDARY_SALES_STAGES.length - 1) {
    return null;
  }
  return SECONDARY_SALES_STAGES[idx + 1].stage;
}

export function getAllowedNextStages(
  currentStage: SecondarySaleStage,
  businessActivity: SalesBusinessActivity,
): readonly SecondarySaleStage[] {
  switch (currentStage) {
    case 'LEAD_QUALIFIED':
      return ['VIEWING_AND_OFFER_NEGOTIATION'];
    case 'VIEWING_AND_OFFER_NEGOTIATION':
      return ['FORM_A_B_AND_CONTRACT_F_MOU'];
    case 'FORM_A_B_AND_CONTRACT_F_MOU':
      return ['KYC_AML_AND_SECURITY_DEPOSIT'];
    case 'KYC_AML_AND_SECURITY_DEPOSIT':
      return ['DEVELOPER_NOC_AND_CLEARANCES'];
    case 'DEVELOPER_NOC_AND_CLEARANCES':
      return businessActivity === 'OFF_PLAN_PRIMARY'
        ? ['TRUSTEE_TRANSFER_APPOINTMENT_GATE', 'FINANCE_VAT_AND_COMMISSION_CLEARANCE']
        : ['TRUSTEE_TRANSFER_APPOINTMENT_GATE'];
    case 'TRUSTEE_TRANSFER_APPOINTMENT_GATE':
      return ['FINANCE_VAT_AND_COMMISSION_CLEARANCE'];
    case 'FINANCE_VAT_AND_COMMISSION_CLEARANCE':
      return ['DLD_TRUSTEE_TRANSFER_COMPLETED'];
    case 'DLD_TRUSTEE_TRANSFER_COMPLETED':
      return [];
  }
}

export function assertDealMutableSecondarySale(
  completedAtIso?: string | null,
  currentStage?: SecondarySaleStage,
): SecondarySaleImmutabilityResult {
  const hasCompletedAt = typeof completedAtIso === 'string' && completedAtIso.trim().length > 0;
  if (hasCompletedAt || currentStage === 'DLD_TRUSTEE_TRANSFER_COMPLETED') {
    return {
      allowed: false,
      httpStatus: 409,
      code: 'IMMUTABLE_COMPLETED_DEAL',
      reason: 'Completed DLD Trustee transfer deals are permanently immutable.',
    };
  }
  return { allowed: true, httpStatus: 200 };
}

export function validateSecondarySaleTransition(
  input: SecondarySaleTransitionInput,
): SecondarySaleTransitionValidation {
  const mutability = assertDealMutableSecondarySale(input.completedAtIso, input.currentStage);
  if (!mutability.allowed) {
    return {
      allowed: false,
      httpStatus: 409,
      code: 'IMMUTABLE_COMPLETED_DEAL',
      reason: mutability.reason ?? 'Completed deals cannot transition.',
      blockingErrors: ['IMMUTABLE_COMPLETED_DEAL'],
    };
  }

  const allowedNext = getAllowedNextStages(input.currentStage, input.businessActivity);
  if (!allowedNext.includes(input.targetStage)) {
    return {
      allowed: false,
      httpStatus: 422,
      code: 'INVALID_STAGE_TRANSITION',
      reason: `Cannot transition from ${input.currentStage} to ${input.targetStage} for ${input.businessActivity}.`,
      blockingErrors: [`INVALID_TRANSITION_${input.currentStage}_TO_${input.targetStage}`],
    };
  }

  const { gateEvaluation } = input;

  if (
    input.targetStage === 'TRUSTEE_TRANSFER_APPOINTMENT_GATE' &&
    input.businessActivity === 'SECONDARY_RESALE' &&
    (!gateEvaluation.canEnterStage6 || !gateEvaluation.appointmentLocked)
  ) {
    return {
      allowed: false,
      httpStatus: 422,
      code: 'TRUSTEE_GATE_OR_APPOINTMENT_BLOCKED',
      reason:
        'Stage 6 entry requires all 1–9 Trustee checklist items and a locked appointment date.',
      blockingErrors: gateEvaluation.blockingErrors,
    };
  }

  if (
    input.targetStage === 'FINANCE_VAT_AND_COMMISSION_CLEARANCE' &&
    !gateEvaluation.canClearStage7
  ) {
    return {
      allowed: false,
      httpStatus: 422,
      code: 'STAGE_7_FINANCE_CLEARANCE_INCOMPLETE',
      reason:
        'Stage 7 entry requires an issued VAT invoice, cleared 5% UAE VAT, and cleared brokerage commission.',
      blockingErrors: ['STAGE_7_VAT_AND_COMMISSION_CLEARANCE_INCOMPLETE'],
    };
  }

  if (
    input.targetStage === 'DLD_TRUSTEE_TRANSFER_COMPLETED' &&
    !gateEvaluation.canEnterStage8
  ) {
    return {
      allowed: false,
      httpStatus: 422,
      code: 'STAGE_8_COMPLETION_BLOCKED',
      reason:
        input.businessActivity === 'OFF_PLAN_PRIMARY'
          ? 'Stage 8 completion requires Stage 7 5% VAT and commission clearance.'
          : 'Stage 8 completion requires passed 1–9 Trustee gate, locked appointment, and Stage 7 VAT/commission clearance.',
      blockingErrors: gateEvaluation.blockingErrors,
    };
  }

  return {
    allowed: true,
    httpStatus: 200,
    fromStage: input.currentStage,
    toStage: input.targetStage,
  };
}
