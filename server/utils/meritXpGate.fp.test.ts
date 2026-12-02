import { describe, it, expect } from 'vitest';
import { applyStatutoryGateMerit } from './meritXpGate.fp.js';

describe('meritXpGate.fp — +500 XP Statutory Gate Reward (60% -> 70%)', () => {
  it('awards +500 XP and upgrades commission split from 60% to 70%', () => {
    expect(applyStatutoryGateMerit(0, 60)).toEqual({
      newXp: 500,
      newSplitPct: 70,
      xpAwarded: 500,
    });
  });
});
