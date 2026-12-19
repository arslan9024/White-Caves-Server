/**
 * leasingPipeline.types.ts — AEGIS V6.0 12-Way Wilkes Types Slice
 *
 * Canonical types for Business Activity #2 (Leasing Properties) Stage 1 -> Stage 8.
 */

export type BusinessActivityType =
  | 'BUY_SELL_OFF_PLAN'
  | 'BUY_SELL_SECONDARY'
  | 'LEASING';

export type LeadTemperatureStage = 'ICE_COLD' | 'COLD' | 'WARM' | 'HOT';

export type WhatsappDeliveryState = 'SENT' | 'DELIVERED' | 'READ_BLUE_TICKS';

export type DamacGatePassStatus =
  | 'NOT_REQUESTED'
  | 'REQUESTED'
  | 'APPROVED'
  | 'REJECTED';

export type ViewingOutcome =
  | 'INTERESTED'
  | 'OFFER_SUBMITTED'
  | 'REJECTED'
  | 'NO_SHOW';

export type LeasingStageNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface LeasingGateInput {
  propertyId: string;
  titleDeedNo?: string | null;
  titleDeedVerifiedAt?: Date | string | null;
  trakheesiPermitNo?: string | null;
  trakheesiExpiryDate?: Date | string | null;
  trakheesiQrCodeUrl?: string | null;
  isMasked?: boolean;
  damacGatePassStatus?: DamacGatePassStatus | null;
  tenantApprovedAt?: Date | string | null;
  landlordApprovedAt?: Date | string | null;
  ejariNumber?: string | null;
  dewaActivationNumber?: string | null;
  invoiceNumber?: string | null;
  companyTrnNumber?: string | null;
}

export interface LeasingGateResult {
  passed: boolean;
  stage: LeasingStageNumber;
  blockers: string[];
}

export interface DepositCalculationInput {
  annualRentAed: number;
  furnished: boolean;
}

export interface DepositCalculationResult {
  depositPercent: number;
  securityDepositAed: number;
}
