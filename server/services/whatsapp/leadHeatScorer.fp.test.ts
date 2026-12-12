import { describe, it, expect } from 'vitest';
import { scoreLeadHeat } from './leadHeatScorer.fp.js';

describe('leadHeatScorer.fp', () => {
  it('classifies unengaged leads as ICE_COLD', () => {
    expect(
      scoreLeadHeat({
        hoursSinceLastReply: null,
        hasViewingIntent: false,
        budgetMatched: false,
        moveInDays: null,
      })
    ).toEqual({ score: 0, tier: 'ICE_COLD' });
  });

  it('classifies recent viewing-intent + budget-matched leads as HOT', () => {
    const res = scoreLeadHeat({
      hoursSinceLastReply: 4,
      hasViewingIntent: true,
      budgetMatched: true,
      moveInDays: 14,
    });
    expect(res.tier).toBe('HOT');
    expect(res.score).toBe(105);
  });

  it('classifies moderate signals as WARM or COLD', () => {
    expect(
      scoreLeadHeat({
        hoursSinceLastReply: 48,
        hasViewingIntent: false,
        budgetMatched: true,
        moveInDays: 60,
      }).tier
    ).toBe('WARM');

    expect(
      scoreLeadHeat({
        hoursSinceLastReply: 100,
        hasViewingIntent: false,
        budgetMatched: true,
        moveInDays: null,
      }).tier
    ).toBe('COLD');
  });
});
