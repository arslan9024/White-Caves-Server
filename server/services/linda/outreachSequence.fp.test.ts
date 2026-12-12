import { describe, it, expect } from 'vitest';
import {
  buildGreetingMessage,
  buildIceBreakerMessage,
  buildRentOrSaleInquiryMessage,
  evaluateReplyEngagement,
  transitionOutreachStage,
} from './outreachSequence.fp.js';

describe('outreachSequence.fp (3-step reply-gated outreach)', () => {
  it('builds standalone greeting without branding, unit numbers, or rent/sale inquiry', () => {
    const msg = buildGreetingMessage({ leadName: 'Ahmed Khan', area: 'DAMAC Hills 2' });
    expect(msg).toContain('Ahmed');
    expect(msg).toContain('DAMAC Hills 2');
    expect(msg.toLowerCase()).not.toContain('rent');
    expect(msg.toLowerCase()).not.toContain('sale');
    expect(msg.toLowerCase()).not.toContain('white caves');
  });

  it('builds standalone ice-breaker without rent/sale inquiry', () => {
    const msg = buildIceBreakerMessage({ area: 'DAMAC Hills 2' });
    expect(msg).toContain('DAMAC Hills 2');
    expect(msg.toLowerCase()).not.toContain('rent');
    expect(msg.toLowerCase()).not.toContain('buy');
  });

  it('blocks Step 3 rent/sale inquiry until inboundReplyCount >= 1', () => {
    const res = buildRentOrSaleInquiryMessage({
      area: 'DAMAC Hills 2',
      stage: 'ICEBREAKER_SENT',
      inboundReplyCount: 0,
    });
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('awaiting_inbound_reply');
  });

  it('halts immediately on STOP or wrong number', () => {
    expect(evaluateReplyEngagement('STOP please').optOut).toBe(true);
    const res = buildRentOrSaleInquiryMessage({
      area: 'DAMAC Hills 2',
      stage: 'ENGAGED_REPLIED',
      inboundReplyCount: 1,
      lastReplyText: 'wrong number',
    });
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('halted_wrong_number');
  });

  it('allows Step 3 when inboundReplyCount >= 1 and positive/neutral intent', () => {
    const res = buildRentOrSaleInquiryMessage({
      area: 'DAMAC Hills 2',
      stage: 'ENGAGED_REPLIED',
      inboundReplyCount: 1,
      lastReplyText: 'Yes, still looking',
      ninaIntent: 'POSITIVE',
    });
    expect(res.allowed).toBe(true);
    expect(res.message).toContain('rent or buy');
  });

  it('transitions stages in strict order', () => {
    let stage = transitionOutreachStage('PENDING', 'GREETING_DISPATCHED');
    expect(stage).toBe('GREETING_SENT');
    stage = transitionOutreachStage(stage, 'ICEBREAKER_DISPATCHED');
    expect(stage).toBe('ICEBREAKER_SENT');
    stage = transitionOutreachStage(stage, 'INBOUND_REPLY');
    expect(stage).toBe('ENGAGED_REPLIED');
    stage = transitionOutreachStage(stage, 'QUALIFY_DISPATCHED');
    expect(stage).toBe('QUALIFYING_RENT_OR_SALE');
  });
});
