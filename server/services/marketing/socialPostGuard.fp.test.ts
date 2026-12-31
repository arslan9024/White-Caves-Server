import { describe, expect, it } from 'vitest';
import { validateSocialPostGuard } from './socialPostGuard.fp.js';

describe('socialPostGuard.fp (AEG-043-P & RERA Compliance)', () => {
  it('blocks posts containing doorNumber, plotNumber, DEWA premise, or agency branding', () => {
    const result = validateSocialPostGuard({
      platform: 'INSTAGRAM',
      caption:
        'Tour Villa No 14, Plot 882, DEWA 123456789 with White Caves Real Estate!',
    });

    expect(result.ok).toBe(false);
    expect(result.violations.length).toBeGreaterThan(0);
  });

  it('blocks property-linked posts when Trakheesi permit or Form A SIGNED is missing', () => {
    const result = validateSocialPostGuard({
      platform: 'TIKTOK',
      caption: '3BR Townhouse in Victoria, DAMAC Hills 2. Message Linda on WhatsApp!',
      propertyId: 'prop_123456',
      trakheesiPermitNo: '',
      formAStatus: 'DRAFT',
      targetStatus: 'SCHEDULED',
    });

    expect(result.ok).toBe(false);
    expect(result.violations.length).toBeGreaterThan(0);
  });

  it('passes clean community/property posts with active Trakheesi & SIGNED Form A', () => {
    const result = validateSocialPostGuard({
      platform: 'INSTAGRAM',
      caption: '3BR Townhouse in Victoria, DAMAC Hills 2. Message Linda on WhatsApp!',
      propertyId: '65f1a2b3c4d5e6f7a8b9c0d1',
      trakheesiPermitNo: '7123456789',
      formAStatus: 'SIGNED',
    });

    expect(result.ok).toBe(true);
    expect(result.violations).toHaveLength(0);
  });
});
