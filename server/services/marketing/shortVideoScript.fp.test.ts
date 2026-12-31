import { describe, expect, it } from 'vitest';
import { generateShortVideoScript } from './shortVideoScript.fp.js';
import { validateSocialPostGuard } from './socialPostGuard.fp.js';

describe('shortVideoScript.fp (DAMAC Hills 2 Reels & TikTok)', () => {
  it('generates a 30s Reel script for Victoria cluster that passes AEG-043-P', () => {
    const script = generateShortVideoScript({
      durationSeconds: 30,
      platform: 'INSTAGRAM',
      format: 'REEL',
      cluster: 'Victoria',
      bedrooms: 3,
      propertyType: 'Townhouse',
      priceAed: 1650000,
    });

    expect(script.durationSeconds).toBe(30);
    expect(script.segments.length).toBeGreaterThanOrEqual(3);

    const guard = validateSocialPostGuard({
      platform: 'INSTAGRAM',
      caption: 'Victoria 3BR Townhouse tour in DAMAC Hills 2',
      videoScript: script,
    });
    expect(guard.ok).toBe(true);
  });
});
