import { describe, expect, it } from 'vitest';
import {
  canPublishListing,
  evaluateListingPublishGuard,
  filterPublishableListings,
  normalizeListingStatus,
} from './listingPublishGuard.fp.js';

describe('listingPublishGuard.fp', () => {
  const now = new Date('2026-12-03T10:00:00Z');
  const validCandidate = {
    id: 'dh2-camelia-01',
    status: 'AVAILABLE',
    trakheesiPermitNo: '7148920194',
    trakheesiExpiryDate: '2027-06-01T00:00:00Z',
    formAStatus: 'SIGNED',
    formAExpiryDate: '2027-05-01T00:00:00Z',
  };

  it('allows publishing only when AVAILABLE + valid unexpired Trakheesi + SIGNED Form A', () => {
    const decision = evaluateListingPublishGuard(validCandidate, now);
    expect(decision.allowed).toBe(true);
    expect(decision.reason).toBeNull();
    expect(decision.normalizedStatus).toBe('AVAILABLE');
    expect(decision.permitNo).toBe('7148920194');
    expect(decision.formAStatus).toBe('SIGNED');
    expect(canPublishListing(validCandidate, now)).toBe(true);
  });

  it('blocks RESERVED and LEASED units immediately', () => {
    const reserved = evaluateListingPublishGuard({ ...validCandidate, status: 'RESERVED' }, now);
    expect(reserved.allowed).toBe(false);
    expect(reserved.reason).toBe('STATUS_NOT_AVAILABLE');
    expect(reserved.normalizedStatus).toBe('RESERVED');

    const leased = evaluateListingPublishGuard({ ...validCandidate, status: 'LEASED' }, now);
    expect(leased.allowed).toBe(false);
    expect(leased.reason).toBe('STATUS_NOT_AVAILABLE');
    expect(leased.normalizedStatus).toBe('LEASED');
  });

  it('blocks missing, malformed, missing-expiry, or expired Trakheesi permits', () => {
    expect(
      evaluateListingPublishGuard({ ...validCandidate, trakheesiPermitNo: '' }, now).reason
    ).toBe('MISSING_TRAKHEESI_PERMIT');

    expect(
      evaluateListingPublishGuard({ ...validCandidate, trakheesiPermitNo: 'bad!' }, now).reason
    ).toBe('INVALID_TRAKHEESI_PERMIT');

    expect(
      evaluateListingPublishGuard({ ...validCandidate, trakheesiExpiryDate: null }, now).reason
    ).toBe('MISSING_TRAKHEESI_EXPIRY');

    expect(
      evaluateListingPublishGuard(
        { ...validCandidate, trakheesiExpiryDate: '2026-11-30T00:00:00Z' },
        now
      ).reason
    ).toBe('TRAKHEESI_PERMIT_EXPIRED');
  });

  it('blocks unsigned or expired Form A agreements', () => {
    expect(
      evaluateListingPublishGuard({ ...validCandidate, formAStatus: 'PENDING' }, now).reason
    ).toBe('FORM_A_NOT_SIGNED');

    expect(
      evaluateListingPublishGuard({ ...validCandidate, formAStatus: null }, now).reason
    ).toBe('FORM_A_NOT_SIGNED');

    expect(
      evaluateListingPublishGuard(
        { ...validCandidate, formAExpiryDate: '2026-12-01T00:00:00Z' },
        now
      ).reason
    ).toBe('FORM_A_EXPIRED');
  });

  it('filters a batch down to strictly publishable listings and normalizes status codes', () => {
    expect(normalizeListingStatus(undefined, 1)).toBe('AVAILABLE');
    expect(normalizeListingStatus(undefined, 4)).toBe('LEASED');

    const list = [
      validCandidate,
      { ...validCandidate, id: 'reserved-1', status: 'RESERVED' },
      { ...validCandidate, id: 'unsigned-1', formAStatus: 'PENDING' },
    ];
    const filtered = filterPublishableListings(list, now);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].id).toBe('dh2-camelia-01');
  });
});
