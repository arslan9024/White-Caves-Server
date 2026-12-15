import { describe, it, expect } from 'vitest';
import { calculateSquadLeaderMetrics } from '../services/compliance/hunterSquadMath.fp.js';

describe('AEG-047 Hunter Team Leader Squad, Override & XP Engine', () => {
  it('computes 70% personal + 10% recruit override and 1.15x multiplier for 3-member squad', () => {
    const res = calculateSquadLeaderMetrics({
      personalGrossAED: 10000,
      teamMembersGrossAED: 20000,
      activeTrainedMembersCount: 3,
      personalVerifiedCount: 10,
      memberVerifiedCount: 20,
      memberClosedDealsCount: 2,
      mistakeCount: 0,
    });

    expect(res.squad.meetsMinSquad).toBe(true);
    expect(res.squad.squadMultiplier).toBe(1.15);
    expect(res.earnings.personalNetAED).toBe(7000);
    expect(res.earnings.leaderOverrideAED).toBe(2000);
    expect(res.earnings.totalLeaderEarningsAED).toBe(9000);
    expect(res.leaderboard.rank).toBe('SQUAD_LEADER_PROBATION');
  });

  it('promotes to ASSISTANT_MANAGER_120K_CAPTAIN with 9-member squad and 120K+ gross', () => {
    const res = calculateSquadLeaderMetrics({
      personalGrossAED: 80000,
      teamMembersGrossAED: 100000,
      activeTrainedMembersCount: 12, // clamped to 9
      personalVerifiedCount: 50,
      memberVerifiedCount: 200,
      memberClosedDealsCount: 10,
      mistakeCount: 0,
    });

    expect(res.squad.activeMembers).toBe(9);
    expect(res.squad.squadMultiplier).toBe(1.45);
    expect(res.leaderboard.rank).toBe('ASSISTANT_MANAGER_120K_CAPTAIN');
  });
});
