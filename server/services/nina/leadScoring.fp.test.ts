import { describe, it, expect } from 'vitest';
import { scoreLeadUrgency } from './leadScoring.fp.js';

describe('leadScoring.fp — Sentiment & Urgency Scoring', () => {
  it('classifies urgent/viewing/cash replies as HOT_NOW', () => {
    expect(scoreLeadUrgency('I am ready for a viewing today, call me')).toEqual({ tier: 'HOT_NOW', score: 90 });
  });

  it('classifies inquiry replies as WARM_7D and empty/other as COLD_30D', () => {
    expect(scoreLeadUrgency('Please send price details')).toEqual({ tier: 'WARM_7D', score: 60 });
    expect(scoreLeadUrgency('Ok')).toEqual({ tier: 'COLD_30D', score: 25 });
  });
});
