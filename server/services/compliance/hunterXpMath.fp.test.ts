import { describe, expect, it } from 'vitest';
import { calculateDealAndTargetXP } from './hunterXpMath.fp';

describe('hunterXpMath.fp', () => {
  it('computes commission split and XP progression deterministically', () => {
    const result = calculateDealAndTargetXP({
      grossCommissionAED: 100_000,
      verifiedCount: 12,
      mistakeCount: 0,
      consecutiveTargetMonths: 1,
    });

    expect(result.split.hunterNetAED + result.split.houseNetAED).toBe(100_000);
    expect(result.leaderboard.totalXP).toBeGreaterThan(0);
    expect(result.targets.monthlyProgressPct).toBeGreaterThan(0);
  });
});
