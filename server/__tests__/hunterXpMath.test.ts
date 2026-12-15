import { describe, it, expect } from 'vitest';
import { calculateDealAndTargetXP } from '../services/compliance/hunterXpMath.fp.js';

describe('AEG-047 Hunter Commission, Target & Leaderboard XP Engine', () => {
  it('computes 70/30 split and promotes to SENIOR_HUNTER at 10K AED monthly target', () => {
    const res = calculateDealAndTargetXP({
      grossCommissionAED: 10000,
      verifiedCount: 5,
      mistakeCount: 0,
      consecutiveTargetMonths: 1,
    });

    expect(res.split).toEqual({
      hunterNetAED: 7000,
      houseNetAED: 3000,
      hunterPct: 70,
      housePct: 30,
    });
    expect(res.targets.hitMonthlyTarget).toBe(true);
    expect(res.targets.monthlyProgressPct).toBe(100);
    // 1000 commissionXP + 75 complianceXP + 500 targetBonusXP = 1575
    expect(res.leaderboard.totalXP).toBe(1575);
    expect(res.leaderboard.rank).toBe('SENIOR_HUNTER');
    expect(res.leaderboard.dailyUnlockQuota).toBe(20);
  });

  it('applies 1.25x streak multiplier at 3+ consecutive 10K+ months and promotes to ELITE_PARTNER_CAPTAIN at 120K AED', () => {
    const res = calculateDealAndTargetXP({
      grossCommissionAED: 120000,
      verifiedCount: 180,
      mistakeCount: 2,
      consecutiveTargetMonths: 3,
    });

    expect(res.split.hunterNetAED).toBe(84000);
    expect(res.split.houseNetAED).toBe(36000);
    expect(res.targets.annualProgressPct).toBe(100);
    expect(res.leaderboard.multiplier).toBe(1.25);
    expect(res.leaderboard.rank).toBe('ELITE_PARTNER_CAPTAIN');
    expect(res.leaderboard.dailyUnlockQuota).toBe(100);
  });
});
