import { describe, expect, it } from 'vitest';
import {
  buildQualificationReply,
  computeQualificationScore,
  sanitizeOutboundWhatsAppText,
  type SocialLeadContext,
} from './socialLeadQualifier.fp';

describe('socialLeadQualifier.fp (AEG-043-P & 3-step flow)', () => {
  it('masks house number, plot number, DEWA premise number, and landlord mobile', () => {
    const raw =
      'Villa No. V-402 on Plot #8812, DEWA Premise 12345678, call landlord +971 50 123 4567.';
    const result = sanitizeOutboundWhatsAppText(raw);

    expect(result.masked).toBe(true);
    expect(result.text).not.toContain('V-402');
    expect(result.text).not.toContain('8812');
    expect(result.text).not.toContain('12345678');
    expect(result.text).not.toContain('050');
    expect(result.text).not.toContain('4567');
  });

  it('progresses through the 3-step qualification flow without leaking sensitive fields', () => {
    const ctx: SocialLeadContext = {
      utmCampaign: 'ig_reel_dh2_virdis',
      clusterName: 'Virdis, DAMAC Hills 2',
      layoutSpecs: '3BR Townhouse · 1,850 sq.ft',
      bedrooms: 3,
      budgetAed: 135000,
      paymentMethod: 'CHEQUES',
      chequeCount: 2,
      moveInDate: '2027-02-01',
      proposedSlots: ['2027-01-05 11:00', '2027-01-05 16:00'],
    };

    const step1 = buildQualificationReply('STAGE_1_CLUSTER_PREFERENCE', ctx);
    expect(step1.nextStage).toBe('STAGE_2_BUDGET_FINANCE');
    expect(step1.message).toContain('ig_reel_dh2_virdis');
    expect(step1.message).toContain('Virdis, DAMAC Hills 2');

    const step2 = buildQualificationReply(step1.nextStage, ctx);
    expect(step2.nextStage).toBe('STAGE_3_VIEWING_SLOTS');
    expect(step2.message).toContain('budget');

    const step3 = buildQualificationReply(step2.nextStage, ctx);
    expect(step3.nextStage).toBe('CONFIRMED');
    expect(step3.message).toContain('2027-01-05 11:00');
    expect(computeQualificationScore(ctx)).toBe(100);
  });
});
