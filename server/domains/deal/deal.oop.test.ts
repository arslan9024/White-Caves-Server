import { describe, it, expect } from 'vitest';
import { DealAggregate } from './deal.oop';
import { canRenderDldPdfOverlay, getPendingManualApprovalStep } from './deal.fp';

describe('DealAggregate Dual-Track Approval', () => {
  it('enforces Sale Track Form A -> Form B -> Dual-Party Form F + VAT', () => {
    const deal = new DealAggregate('D-SALE-1', 'SALE');
    expect(getPendingManualApprovalStep(deal.snapshot)).toBe('FORM_A_SELLER_LISTING');
    deal.approveStep('FORM_A');
    deal.approveStep('FORM_B');
    deal.approveStep('FORM_F_SELLER');
    deal.approveStep('FORM_F_BUYER');
    expect(canRenderDldPdfOverlay(deal.snapshot)).toBe(false);
    deal.approveStep('VAT_CLEARED');
    expect(canRenderDldPdfOverlay(deal.snapshot)).toBe(true);
    expect(deal.completeDeal().status).toBe('COMPLETED');
  });

  it('enforces Leasing Track Tenant + Landlord Unified Tenancy + VAT', () => {
    const deal = new DealAggregate('D-LEASE-1', 'LEASING');
    deal.approveStep('TENANCY_TENANT');
    expect(getPendingManualApprovalStep(deal.snapshot)).toBe('UNIFIED_TENANCY_LANDLORD_SIGNATURE');
    deal.approveStep('TENANCY_LANDLORD');
    deal.approveStep('VAT_CLEARED');
    expect(deal.completeDeal().status).toBe('COMPLETED');
  });
});
