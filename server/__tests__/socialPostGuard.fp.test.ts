import { describe, it, expect } from 'vitest';
import {
  buildDeterministicUtmCampaign,
  buildWhatsAppLindaCtaUrl,
  evaluateSocialPostGuard,
} from '../services/marketing/socialPostGuard.fp.js';

describe('socialPostGuard.fp (AEG-043-P & RERA Compliance)', () => {
  it('blocks doorNumber, plotNumber, dewaPremiseNo, and agency branding', () => {
    const res = evaluateSocialPostGuard({
      platform: 'INSTAGRAM',
      caption:
        'Check out Villa No 12, Plot 445-A, DEWA 123456789 with White Caves!',
      clusterName: 'Victoria',
    });

    expect(res.ok).toBe(false);
    expect(res.violations.some((v) => v.field === 'doorNumber')).toBe(true);
    expect(res.violations.some((v) => v.field === 'plotNumber')).toBe(true);
    expect(res.violations.some((v) => v.field === 'dewaPremiseNo')).toBe(true);
    expect(res.violations.some((v) => v.field === 'agencyBranding')).toBe(true);
  });

  it('blocks property-linked post without active Trakheesi permit and SIGNED Form A', () => {
    const res = evaluateSocialPostGuard({
      platform: 'TIKTOK',
      caption: 'Beautiful 3-bed townhouse in Centaury, DAMAC Hills 2!',
      propertyId: 'prop_123456',
      trakheesiPermitNo: null,
      formAStatus: 'DRAFT',
      clusterName: 'Centaury',
    });

    expect(res.ok).toBe(false);
    expect(res.violations.some((v) => v.code === 'RERA_PERMIT_LOCK')).toBe(true);
  });

  it('passes clean cluster post with active Trakheesi & SIGNED Form A and builds deterministic UTM', () => {
    const res = evaluateSocialPostGuard({
      platform: 'INSTAGRAM',
      caption: 'Sunlit 3-bed townhouse in Primrose, DAMAC Hills 2.',
      propertyId: '507f1f77bcf86cd799439011',
      trakheesiPermitNo: '7123456789',
      formAStatus: 'SIGNED',
      clusterName: 'Primrose',
    });

    expect(res.ok).toBe(true);
    expect(res.violations).toHaveLength(0);
    expect(res.utmCampaign).toBe(
      buildDeterministicUtmCampaign('INSTAGRAM', 'Primrose', '507f1f77bcf86cd799439011'),
    );
    expect(res.whatsappLindaUrl).toBe(buildWhatsAppLindaCtaUrl(res.utmCampaign));
  });
});
