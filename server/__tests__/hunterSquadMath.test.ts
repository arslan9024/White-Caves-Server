import { describe, it, expect } from 'vitest';
import {
  calculateSquadLeaderMetrics,
  evaluateCaptainTierAndDemotion,
} from '../services/compliance/hunterSquadMath.fp.js';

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

  it('evaluates 1x Individual, Provisional Pair (2 people), Path A Solo 3x, Path B Squad 3x, and Strict Demotion', () => {
    const below1x = evaluateCaptainTierAndDemotion({
      headcount: 1,
      personalMonthlyAED: 8000,
      teamMembersMonthlyAED: 0,
    });
    expect(below1x.tier).toBe('INDIVIDUAL');
    expect(below1x.effectiveSplit).toBe(0.5);
    expect(below1x.scoreboardStatus).toBe('TERMINATION_REVIEW');

    const pair = evaluateCaptainTierAndDemotion({
      headcount: 2,
      personalMonthlyAED: 12000,
      teamMembersMonthlyAED: 10000,
    });
    expect(pair.tier).toBe('PROVISIONAL_PAIR');
    expect(pair.effectiveSplit).toBe(0.5);
    expect(pair.scoreboardStatus).toBe('LEADERBOARD_ELIGIBLE');

    const loneWolf = evaluateCaptainTierAndDemotion({
      headcount: 1,
      personalMonthlyAED: 30000,
      teamMembersMonthlyAED: 0,
    });
    expect(loneWolf.tier).toBe('CAPTAIN');
    expect(loneWolf.unlockPath).toBe('LONE_WOLF_SOLO_3X');
    expect(loneWolf.effectiveSplit).toBe(0.7);

    const squadBuilder = evaluateCaptainTierAndDemotion({
      headcount: 3,
      personalMonthlyAED: 10000,
      teamMembersMonthlyAED: 20000,
    });
    expect(squadBuilder.tier).toBe('CAPTAIN');
    expect(squadBuilder.unlockPath).toBe('SQUAD_BUILDER_TEAM_3X');
    expect(squadBuilder.effectiveSplit).toBe(0.7);

    const demoted = evaluateCaptainTierAndDemotion({
      headcount: 2,
      personalMonthlyAED: 10000,
      teamMembersMonthlyAED: 15000,
      wasPreviouslyCaptain: true,
    });
    expect(demoted.tier).toBe('PROVISIONAL_PAIR');
    expect(demoted.effectiveSplit).toBe(0.5);
    expect(demoted.autoDemoted).toBe(true);
    expect(demoted.scoreboardStatus).toBe('DEMOTED_TO_50_50');
  });
});
