import { describe, it, expect } from 'vitest';
import {
  generateBatchVideoScripts,
  generateShortVideoScript,
  MAX_BATCH_SCRIPT_ITEMS,
} from '../services/marketing/shortVideoScript.fp.js';

describe('shortVideoScript.fp (Single & Batch DAMAC Hills 2 Scripts)', () => {
  it('generates a clean 30s Reels script with deterministic WhatsApp Linda UTM', () => {
    const script = generateShortVideoScript({
      platform: 'INSTAGRAM',
      durationSec: 30,
      clusterName: 'Victoria',
      bedrooms: 3,
      priceAed: 1650000,
      keyFeature: 'upgraded kitchen & landscaped garden',
    });

    expect(script.platform).toBe('INSTAGRAM');
    expect(script.durationSec).toBe(30);
    expect(script.segments.length).toBe(4);
    expect(script.utmCampaign).toBe('wc_instagram_victoria');
    expect(script.whatsappLindaUrl).toContain('utm_campaign=wc_instagram_victoria');
  });

  it('generates batch scripts up to MAX_BATCH_SCRIPT_ITEMS with AEG-043-P & RERA checks', () => {
    const clusters = ['Victoria', 'Centaury', 'Primrose', 'Vardon', 'Janusia'];
    const batch = generateBatchVideoScripts(
      clusters.map((clusterName, idx) => ({
        clusterName,
        propertyId: `507f1f77bcf86cd79943901${idx}`,
        trakheesiPermitNo: idx % 2 === 0 ? `7100000${idx}` : null,
        formAStatus: idx % 2 === 0 ? 'SIGNED' : 'PENDING',
      })),
      'TIKTOK',
      15,
    );

    expect(batch).toHaveLength(5);
    expect(batch[0].reraReady).toBe(true);
    expect(batch[0].guard.ok).toBe(true);
    expect(batch[1].reraReady).toBe(false);
    expect(batch[1].guard.ok).toBe(false);
    expect(MAX_BATCH_SCRIPT_ITEMS).toBe(10);
  });
});
