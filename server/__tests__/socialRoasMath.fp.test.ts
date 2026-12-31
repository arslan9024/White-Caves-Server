import { describe, it, expect } from 'vitest';
import {
  aggregateSocialRoas,
  calculateSocialRoas,
} from '../services/marketing/socialRoasMath.fp.js';

describe('socialRoasMath.fp (CPL & Commission ROAS)', () => {
  it('computes CPL, conversion rates, net commission, and ROAS multiplier', () => {
    const metrics = calculateSocialRoas({
      adSpendAed: 2000,
      impressions: 50000,
      clicks: 1200,
      leadsGenerated: 40,
      viewingsBooked: 10,
      closedDealsCount: 2,
      grossCommissionAed: 64000,
    });

    expect(metrics.cplAed).toBe(50);
    expect(metrics.leadToViewingRatePct).toBe(25);
    expect(metrics.viewingToCloseRatePct).toBe(20);
    expect(metrics.roasMultiplier).toBe(32);
    expect(metrics.netCommissionAed).toBe(62000);
  });

  it('aggregates multiple posts safely when adSpendAed is 0', () => {
    const total = aggregateSocialRoas([
      {
        adSpendAed: 0,
        impressions: 1000,
        clicks: 50,
        leadsGenerated: 5,
        viewingsBooked: 1,
        closedDealsCount: 0,
        grossCommissionAed: 0,
      },
    ]);

    expect(total.cplAed).toBe(0);
    expect(total.roasMultiplier).toBe(0);
    expect(total.netCommissionAed).toBe(0);
  });
});
