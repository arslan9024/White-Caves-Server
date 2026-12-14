// server/services/deals/maryInventoryApproval.fp.test.ts
import { describe, expect, it } from 'vitest';
import {
  buildInternalInventoryDraft,
  canApproveListingForPortal,
  sanitizeListingForPublicFeed,
  type HotLeadSummary,
} from './maryInventoryApproval.fp';

const baseLead: HotLeadSummary = {
  threadId: 'thr-dh2-101',
  clusterName: 'Avencia',
  bedrooms: 3,
  layoutType: 'R2-M',
  askingPriceAed: 120000,
  listingType: 'RENT',
  landlordName: 'Ahmed Al Maktoum',
  landlordPhone: '+971501234567',
  verifiedDocs: ['TITLE_DEED', 'EMIRATES_ID', 'DLD_FORM_A'],
  doorNumber: '42',
  plotNumber: 'P-998',
  dewaPremiseNo: 'DEWA-778899',
  trakheesiPermitNo: 'TRK-2026-8812',
  trakheesiExpiryIso: '2027-06-01T00:00:00.000Z',
};

describe('maryInventoryApproval.fp', () => {
  it('routes verified landlord leads to Mary Floor 7 queue with portalPublished=false', () => {
    const draft = buildInternalInventoryDraft(baseLead, 'DH2-AVENCIA-101');
    expect(draft.reviewStatus).toBe('PENDING_MARY_REVIEW');
    expect(draft.portalPublished).toBe(false);
    expect(draft.assignedInventoryManager).toBe('Mary');
    expect(draft.floor).toBe(7);
  });

  it('blocks PENDING_MARY_REVIEW or missing Trakheesi from public portal', () => {
    const draft = buildInternalInventoryDraft(baseLead, 'DH2-AVENCIA-101');
    expect(canApproveListingForPortal(draft, Date.parse('2026-12-01T00:00:00.000Z')).allowed).toBe(
      false,
    );

    const approved = { ...draft, reviewStatus: 'PORTAL_APPROVED' as const };
    expect(
      canApproveListingForPortal(approved, Date.parse('2026-12-01T00:00:00.000Z')).allowed,
    ).toBe(true);
  });

  it('strips AEG-043-P private fields from public masked listings', () => {
    const draft = buildInternalInventoryDraft(baseLead, 'DH2-AVENCIA-101');
    const masked = sanitizeListingForPublicFeed(draft) as unknown as Record<string, unknown>;
    expect(masked.community).toBe('DAMAC Hills 2');
    expect(masked.clusterName).toBe('Avencia');
    expect(masked.doorNumber).toBeUndefined();
    expect(masked.plotNumber).toBeUndefined();
    expect(masked.dewaPremiseNo).toBeUndefined();
    expect(masked.landlordPhone).toBeUndefined();
    expect(masked.landlordName).toBeUndefined();
  });
});
