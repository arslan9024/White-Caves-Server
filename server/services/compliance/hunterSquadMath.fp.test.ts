import { describe, expect, it } from 'vitest';
import {
  calculateSquadLeaderMetrics,
  evaluateCaptainTierAndDemotion,
} from './hunterSquadMath.fp';

describe('hunterSquadMath.fp', () => {
  it('calculates squad leader earnings and XP deterministically', () => {
    const result = calculateSquadLeaderMetrics({
      personalGrossAED: 100_000,
      teamMembersGrossAED: 200_000,
      activeTrainedMembersCount: 5,
      personalVerifiedCount: 10,
      memberVerifiedCount: 20,
      memberClosedDealsCount: 2,
      mistakeCount: 0,
    });

    expect(result.earnings.personalNetAED).toBeGreaterThan(0);
    expect(result.earnings.leaderOverrideAED).toBeGreaterThan(0);
    expect(result.earnings.totalGrossGeneratedAED).toBe(300_000);
    expect(result.leaderboard.totalXP).toBeGreaterThan(0);
  });

  it('evaluates captain tier and demotion status', () => {
    const captain = evaluateCaptainTierAndDemotion({
      headcount: 4,
      personalMonthlyAED: 15_000,
      teamMembersMonthlyAED: 20_000,
      wasPreviouslyCaptain: false,
    });
    expect(captain.tier).toBe('CAPTAIN');
    expect(captain.autoDemoted).toBe(false);

    const demoted = evaluateCaptainTierAndDemotion({
      headcount: 1,
      personalMonthlyAED: 5_000,
      teamMembersMonthlyAED: 0,
      wasPreviouslyCaptain: true,
    });
    expect(demoted.autoDemoted).toBe(true);
    expect(demoted.scoreboardStatus).toBe('DEMOTED_TO_50_50');
  });
});
