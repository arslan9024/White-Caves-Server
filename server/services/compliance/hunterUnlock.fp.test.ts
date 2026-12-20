import { describe, expect, it } from 'vitest';
import {
  computeNextHunterTier,
  evaluateFourKeyMatch,
  getDailyQuotaForTier,
  HUNTER_COOLDOWN_MS,
  isHunterInCooldown,
} from './hunterUnlock.fp';

describe('hunterUnlock.fp', () => {
  const dbRecord = {
    id: 'prop-1',
    dewaPremiseNo: 'DEWA-1234',
    unitNumber: 'Villa 12',
    clusterName: 'Damac Hills 2',
    clusterNumber: 'C-09',
    ownerName: 'Arslan Malik',
    ownerMobile: '+971500000000',
    occupancyStatus: 'VACANT',
  };

  it('unlocks owner payload only on exact normalized 4-key match', () => {
    const match = evaluateFourKeyMatch(
      {
        dewaPremiseNo: 'dewa 1234',
        unitNumber: 'VILLA-12',
        clusterName: 'damac hills 2',
        clusterNumber: 'c09',
      },
      dbRecord
    );
    expect(match.verified).toBe(true);
    expect(match.failedFields).toEqual([]);
    expect(match.payload?.ownerMobile).toBe('+971500000000');
  });

  it('masks owner payload when any key fails', () => {
    const mismatch = evaluateFourKeyMatch(
      {
        dewaPremiseNo: 'WRONG',
        unitNumber: 'Villa 12',
        clusterName: 'Damac Hills 2',
        clusterNumber: 'C-09',
      },
      dbRecord
    );
    expect(mismatch.verified).toBe(false);
    expect(mismatch.failedFields).toEqual(['dewa']);
    expect(mismatch.payload).toBeNull();
  });

  it('computes quotas, cooldown, and tier progression deterministically', () => {
    expect(getDailyQuotaForTier('HUNTER_PROBATION')).toBe(5);
    expect(getDailyQuotaForTier('AGENT_PROMOTED')).toBe(50);
    expect(isHunterInCooldown(3, 1_000_000, 1_000_000 + 1000)).toBe(true);
    expect(isHunterInCooldown(3, 1_000_000, 1_000_000 + HUNTER_COOLDOWN_MS + 1)).toBe(false);
    expect(computeNextHunterTier(10, 0)).toBe('HUNTER_VERIFIED');
    expect(computeNextHunterTier(2, 1)).toBe('AGENT_PROMOTED');
  });
});
