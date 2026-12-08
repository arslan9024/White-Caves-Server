import { describe, expect, it } from 'vitest';
import type { LeasingDeal, SaleDeal } from '../../../shared/contracts/dealTypes.js';
import { DEAL_PIPELINES, transitionDeal } from './dealLifecycle.fp.js';

describe('dealLifecycle.fp — Composable Leasing & Sale Pipelines', () => {
  it('advances a LeasingDeal through shared stages and leasing closing stages', () => {
    let deal: LeasingDeal = {
      id: 'deal-lease-1',
      kind: 'LEASING',
      propertyId: 'prop-dh2-101',
      area: 'DAMAC Hills 2',
      stage: 'LEAD_QUALIFIED',
      landlord: { id: 'll-1', role: 'LANDLORD' },
      tenant: { id: 'tn-1', role: 'TENANT' },
      updatedAt: '2026-12-08T10:00:00Z',
    };

    const events = [
      { type: 'SCHEDULE_VIEWING' },
      { type: 'COMPLETE_VIEWING' },
      { type: 'SUBMIT_OFFER', amountAed: 95000 },
      { type: 'ACCEPT_OFFER' },
      { type: 'AUTHORIZE_OWNER_LISTING' },
      { type: 'VERIFY_TENANT_KYC' },
      { type: 'DRAFT_TENANCY_CONTRACT' },
      { type: 'SIGN_TENANCY_CONTRACT' },
      { type: 'COLLECT_CHEQUES_AND_DEPOSIT' },
      { type: 'REGISTER_EJARI' },
      { type: 'COMPLETE_DEWA_HANDOVER' },
    ] as const;

    for (const ev of events) {
      const res = transitionDeal(deal, ev);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      deal = res.deal as LeasingDeal;
    }

    expect(deal.stage).toBe('DEWA_AND_HANDOVER_COMPLETED');
    expect(deal.offerAmountAed).toBe(95000);
    expect(DEAL_PIPELINES.LEASING).toContain('EJARI_REGISTERED');
  });

  it('advances a SaleDeal through Form A/B and Form F MOU stages', () => {
    let deal: SaleDeal = {
      id: 'deal-sale-1',
      kind: 'SALE',
      propertyId: 'prop-marina-202',
      area: 'Dubai Marina',
      stage: 'LEAD_QUALIFIED',
      seller: { id: 'sl-1', role: 'SELLER' },
      buyer: { id: 'by-1', role: 'BUYER' },
      updatedAt: '2026-12-08T10:00:00Z',
    };

    const events = [
      { type: 'SCHEDULE_VIEWING' },
      { type: 'COMPLETE_VIEWING' },
      { type: 'SUBMIT_OFFER', amountAed: 2_400_000 },
      { type: 'ENTER_NEGOTIATION', amountAed: 2_350_000 },
      { type: 'ACCEPT_OFFER' },
      { type: 'SIGN_RERA_FORMS_A_AND_B' },
      { type: 'SIGN_FORM_F_MOU' },
      { type: 'COMPLETE_AML_AND_DEPOSIT' },
      { type: 'OBTAIN_DEVELOPER_NOC' },
      { type: 'COMPLETE_DLD_TRANSFER' },
    ] as const;

    for (const ev of events) {
      const res = transitionDeal(deal, ev);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      deal = res.deal as SaleDeal;
    }

    expect(deal.stage).toBe('DLD_TRUSTEE_TRANSFER');
    expect(deal.offerAmountAed).toBe(2_350_000);
    expect(DEAL_PIPELINES.SALE).toContain('FORM_F_MOU_SIGNED');
  });

  it('rejects cross-branch events (e.g. Form F on a LeasingDeal)', () => {
    const deal: LeasingDeal = {
      id: 'deal-lease-2',
      kind: 'LEASING',
      propertyId: 'prop-jvc-303',
      area: 'JVC',
      stage: 'OFFER_ACCEPTED',
      landlord: { id: 'll-2', role: 'LANDLORD' },
      tenant: { id: 'tn-2', role: 'TENANT' },
      updatedAt: '2026-12-08T10:00:00Z',
    };

    const res = transitionDeal(deal, { type: 'SIGN_FORM_F_MOU' });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain('Unsupported leasing event');
    }
  });
});
