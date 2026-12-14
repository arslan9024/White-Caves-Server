import { describe, it, expect } from 'vitest';
import {
  computeDispatchDelayMs,
  evaluateLeadHeatTransition,
  isWithinDubaiQuietHours,
  sanitizeOutboundCampaignCopy,
} from './campaignDispatch.fp';
import { NINA_100_SCENARIOS, NINA_SEPARATED_OPENERS } from '../nadia/ninaScenarios100.data';

describe('campaignDispatch.fp', () => {
  it('enforces Dubai quiet hours 21:00-09:00 GST (UTC+4)', () => {
    // 18:00 UTC = 22:00 GST -> quiet
    expect(isWithinDubaiQuietHours(new Date('2026-12-14T18:00:00Z'))).toBe(true);
    // 06:00 UTC = 10:00 GST -> active
    expect(isWithinDubaiQuietHours(new Date('2026-12-14T06:00:00Z'))).toBe(false);
  });

  it('strips unit/plot numbers and agency branding', () => {
    const clean = sanitizeOutboundCampaignCopy(
      'Hi from White Caves Real Estate LLC, is Villa 1234 in DAMAC Hills 2 available?'
    );
    expect(clean).not.toContain('1234');
    expect(clean).not.toContain('White Caves');
    expect(clean).toContain('DAMAC Hills 2');
  });

  it('applies 2x probation delay multiplier', () => {
    expect(computeDispatchDelayMs(2000, true, 0)).toBe(4000);
    expect(computeDispatchDelayMs(2000, false, 0)).toBe(2000);
  });

  it('promotes lead heat tiers on reply, budget, and viewing intent', () => {
    expect(evaluateLeadHeatTransition('ICE_COLD', 'Hello', false)).toBe('COLD');
    expect(evaluateLeadHeatTransition('COLD', 'My budget is 120k AED', false)).toBe('WARM');
    expect(evaluateLeadHeatTransition('WARM', 'Can we book a viewing?', true)).toBe('HOT');
  });

  it('includes 100 categorized Nina scenarios and separated openers', () => {
    expect(NINA_100_SCENARIOS).toHaveLength(100);
    expect(NINA_SEPARATED_OPENERS.greetingOnly).not.toContain('sale');
    expect(NINA_SEPARATED_OPENERS.rentAvailabilityInquiry).toContain('rent');
    expect(NINA_SEPARATED_OPENERS.saleAvailabilityInquiry).toContain('sale');
  });
});
