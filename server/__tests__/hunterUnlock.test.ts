import { describe, it, expect } from 'vitest';
import {
  evaluateFourKeyMatch,
  computeNextHunterTier,
  isHunterInCooldown,
} from '../services/compliance/hunterUnlock.fp.js';
import {
  HunterRewardService,
  HunterRewardRepository,
  HunterAccountState,
} from '../services/compliance/hunterReward.service.js';

function createInMemoryRepo(initialState: HunterAccountState): HunterRewardRepository {
  let state = { ...initialState };
  return {
    async getHunterState(hunterId) {
      return hunterId === state.hunterId ? { ...state } : null;
    },
    async findPropertyByUnitAndCluster() {
      return {
        id: 'prop-dh2-142',
        dewaPremiseNo: '123456789',
        unitNumber: '142',
        clusterName: 'Primrose',
        clusterNumber: '12',
        ownerName: 'Ahmed Al Mansoor',
        ownerMobile: '+971501234567',
        occupancyStatus: 'VACANT',
      };
    },
    async recordSuccessfulUnlock(_hunterId, entry, nextTier) {
      state = {
        ...state,
        tier: nextTier,
        dailyUnlocksUsed: state.dailyUnlocksUsed + 1,
        consecutiveStrikes: 0,
        verifiedCount: state.verifiedCount + 1,
        complianceScore: state.complianceScore + entry.pointsAwarded,
      };
    },
    async recordFailedAttempt(_hunterId, nowMs) {
      state = {
        ...state,
        consecutiveStrikes: state.consecutiveStrikes + 1,
        lastStrikeAtMs: nowMs,
      };
    },
  };
}

describe('AEG-047 Hunter 4-Key Unlock & IDOR Protection', () => {
  it('never leaks ownerMobile or ownerName on partial match (AEG-043-P)', () => {
    const result = evaluateFourKeyMatch(
      {
        dewaPremiseNo: '999999999', // wrong DEWA
        unitNumber: '142',
        clusterName: 'Primrose',
        clusterNumber: '12',
      },
      {
        id: 'prop-dh2-142',
        dewaPremiseNo: '123456789',
        unitNumber: '142',
        clusterName: 'Primrose',
        clusterNumber: '12',
        ownerName: 'Ahmed Al Mansoor',
        ownerMobile: '+971501234567',
        occupancyStatus: 'VACANT',
      }
    );

    expect(result.verified).toBe(false);
    expect(result.failedFields).toEqual(['dewa']);
    expect(result.payload).toBeNull();
  });

  it('unlocks ownerMobile and awards 10 compliance points on 100% 4-key match', async () => {
    const repo = createInMemoryRepo({
      hunterId: 'hunter-jerry',
      role: 'ROLE_HUNTER',
      tier: 'HUNTER_PROBATION',
      dailyUnlocksUsed: 0,
      consecutiveStrikes: 0,
      lastStrikeAtMs: null,
      verifiedCount: 0,
      closedDealsCount: 0,
      complianceScore: 0,
    });
    const service = new HunterRewardService(repo);

    const res = await service.verifyAndUnlock('hunter-jerry', 'ROLE_HUNTER', {
      dewaPremiseNo: '123-456-789',
      unitNumber: '142',
      clusterName: 'primrose',
      clusterNumber: '12',
    });

    expect(res.status).toBe(200);
    expect(res.body.verified).toBe(true);
    expect(res.body.payload?.ownerMobile).toBe('+971501234567');
    expect(res.body.complianceScore).toBe(10);
    expect(res.body.dailyQuotaRemaining).toBe(4);
  });

  it('blocks unauthorized roles (IDOR) with 403', async () => {
    const repo = createInMemoryRepo({
      hunterId: 'hunter-jerry',
      role: 'ROLE_HUNTER',
      tier: 'HUNTER_PROBATION',
      dailyUnlocksUsed: 0,
      consecutiveStrikes: 0,
      lastStrikeAtMs: null,
      verifiedCount: 0,
      closedDealsCount: 0,
      complianceScore: 0,
    });
    const service = new HunterRewardService(repo);

    const res = await service.verifyAndUnlock('hunter-jerry', 'ROLE_GUEST', {
      dewaPremiseNo: '123456789',
      unitNumber: '142',
      clusterName: 'Primrose',
      clusterNumber: '12',
    });

    expect(res.status).toBe(403);
    expect(res.body.payload).toBeNull();
  });

  it('enforces daily quota and 3-strike anti-scraping cooldown', async () => {
    const now = 1_700_000_000_000;
    expect(isHunterInCooldown(3, now - 1000, now)).toBe(true);
    expect(isHunterInCooldown(3, now - 3 * 60 * 60 * 1000, now)).toBe(false);
    expect(computeNextHunterTier(10, 0)).toBe('HUNTER_VERIFIED');
    expect(computeNextHunterTier(10, 1)).toBe('AGENT_PROMOTED');

    const repo = createInMemoryRepo({
      hunterId: 'hunter-jerry',
      role: 'ROLE_HUNTER',
      tier: 'HUNTER_PROBATION',
      dailyUnlocksUsed: 5,
      consecutiveStrikes: 0,
      lastStrikeAtMs: null,
      verifiedCount: 5,
      closedDealsCount: 0,
      complianceScore: 50,
    });
    const service = new HunterRewardService(repo);

    const res = await service.verifyAndUnlock('hunter-jerry', 'ROLE_HUNTER', {
      dewaPremiseNo: '123456789',
      unitNumber: '142',
      clusterName: 'Primrose',
      clusterNumber: '12',
    });
    expect(res.status).toBe(429);
    expect(res.body.error).toBe('DAILY_UNLOCK_QUOTA_EXCEEDED');
  });
});
