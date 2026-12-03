import { describe, it, expect } from 'vitest';
import {
  hasValidTrakheesiPermit,
  validatePortalFeedListings,
} from './portalFeedValidator.fp.js';

describe('portalFeedValidator.fp', () => {
  const now = new Date('2026-12-01T00:00:00Z');

  it('excludes listings missing or expired Trakheesi permits', () => {
    const listings = [
      {
        id: 'prop-valid',
        title: 'DH2 Villa',
        trakheesiPermitNo: 'TRK-12345',
        trakheesiExpiryDate: '2026-12-10T00:00:00Z',
        formAExpiryDate: '2026-12-08T00:00:00Z',
      },
      {
        id: 'prop-missing',
        title: 'Missing Permit',
        trakheesiPermitNo: '',
        trakheesiExpiryDate: '2027-01-01T00:00:00Z',
      },
      {
        id: 'prop-expired',
        title: 'Expired Permit',
        trakheesiPermitNo: 'TRK-999',
        trakheesiExpiryDate: '2026-11-20T00:00:00Z',
      },
    ];

    expect(hasValidTrakheesiPermit(listings[0], now)).toBe(true);
    expect(hasValidTrakheesiPermit(listings[1], now)).toBe(false);
    expect(hasValidTrakheesiPermit(listings[2], now)).toBe(false);

    const result = validatePortalFeedListings(listings, now);
    expect(result.validListings.map((l: any) => l.id)).toEqual(['prop-valid']);
    expect(result.excludedIds).toEqual(['prop-missing', 'prop-expired']);
    expect(result.expiringWithin14Days).toHaveLength(2);
    expect(result.expiringWithin14Days.map((a: any) => a.type)).toEqual(['TRAKHEESI', 'FORM_A']);
  });
});
