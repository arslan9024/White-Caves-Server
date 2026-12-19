/**
 * salesPipeline.types.ts — AEGIS V6.0 12-Way Wilkes Types Slice
 *
 * Canonical types for Business Activity #1 (Buying & Selling: Off-Plan & Secondary Sales).
 */

export type SalesTrackType = 'BUY_SELL_OFF_PLAN' | 'BUY_SELL_SECONDARY';

export type SalesGateStage =
  | 'FORM_A_B_MANDATE'
  | 'FORM_F_MOU_DEPOSIT'
  | 'DEVELOPER_NOC'
  | 'DLD_TRUSTEE_TRANSFER'
  | 'OFF_PLAN_ESCROW_BOOKING'
  | 'SPA_OQOOD_REGISTRATION'
  | 'FTA_COMMISSION_SETTLEMENT';

export interface SalesGateInput {
  propertyId: string;
  track: SalesTrackType;
  salePriceAed: number;
  formASigned?: boolean;
  formBSigned?: boolean;
  formFSigned?: boolean;
  mouDepositCleared?: boolean;
  developerNocNumber?: string | null;
  dldTransferReceiptNo?: string | null;
  newTitleDeedNo?: string | null;
  reraEscrowAccountNo?: string | null;
  spaSigned?: boolean;
  oqoodCertificateNo?: string | null;
  invoiceNumber?: string | null;
  companyTrnNumber?: string | null;
}

export interface SalesGateResult {
  passed: boolean;
  stage: SalesGateStage;
  blockers: string[];
}

export interface SalesFeeBreakdown {
  salePriceAed: number;
  dldTransferFeeAed: number;
  trusteeFeeAed: number;
  trusteeVatAed: number;
  mouDepositAed: number;
  grossCommissionAed: number;
  commissionVatAed: number;
  totalCommissionPayableAed: number;
}
