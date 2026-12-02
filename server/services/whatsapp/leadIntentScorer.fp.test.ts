import { describe, it, expect } from 'vitest';
import { scoreInboundLeadIntent } from './leadIntentScorer.fp.js';

describe('leadIntentScorer.fp', () => {
  it('tags HOT_SELLER when available, price, viewing, or commission is mentioned', () => {
    const res = scoreInboundLeadIntent(
      'Yes it is still available, price is 2.4M AED, viewing tomorrow? What is your commission?'
    );
    expect(res.isHotSeller).toBe(true);
    expect(res.tag).toBe('HOT_SELLER');
    expect(res.priority).toBe('HIGH');
    expect(res.score).toBe(100);
    expect(res.matchedKeywords).toEqual(['available', 'price', 'viewing', 'commission']);
  });

  it('returns NEUTRAL for non-intent messages', () => {
    const res = scoreInboundLeadIntent('Okay thanks');
    expect(res.isHotSeller).toBe(false);
    expect(res.tag).toBe('NEUTRAL');
    expect(res.priority).toBe('NORMAL');
    expect(res.score).toBe(0);
  });
});
