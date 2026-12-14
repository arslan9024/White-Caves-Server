// server/domains/deal/deal.fp.ts (< 350 lines | AEG-042 & AEG-046)
export type DealTrack = 'SALE' | 'LEASING';

export interface DealApprovalState {
  readonly track: DealTrack;
  readonly formASigned: boolean;
  readonly formBSigned: boolean;
  readonly formFSellerSigned: boolean;
  readonly formFBuyerSigned: boolean;
  readonly tenancyTenantSigned: boolean;
  readonly tenancyLandlordSigned: boolean;
  readonly vatCleared: boolean;
}

export function canRenderDldPdfOverlay(state: DealApprovalState): boolean {
  if (!state.vatCleared) return false;
  if (state.track === 'SALE') {
    return (
      state.formASigned &&
      state.formBSigned &&
      state.formFSellerSigned &&
      state.formFBuyerSigned
    );
  }
  return state.tenancyTenantSigned && state.tenancyLandlordSigned;
}

export function getPendingManualApprovalStep(state: DealApprovalState): string | null {
  if (state.track === 'SALE') {
    if (!state.formASigned) return 'FORM_A_SELLER_LISTING';
    if (!state.formBSigned) return 'FORM_B_BUYER_REPRESENTATION';
    if (!state.formFSellerSigned) return 'FORM_F_SELLER_SIGNATURE';
    if (!state.formFBuyerSigned) return 'FORM_F_BUYER_SIGNATURE';
  } else {
    if (!state.tenancyTenantSigned) return 'UNIFIED_TENANCY_TENANT_SIGNATURE';
    if (!state.tenancyLandlordSigned) return 'UNIFIED_TENANCY_LANDLORD_SIGNATURE';
  }
  if (!state.vatCleared) return 'FINANCE_VAT_CLEARANCE';
  return null;
}
