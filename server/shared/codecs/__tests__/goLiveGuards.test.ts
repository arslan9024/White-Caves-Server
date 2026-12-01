import { describe, it, expect } from 'vitest';
import { evaluateTrakheesiPublishability } from '../trakheesiGuard.fp.js';
import { maskPublicPropertyDto } from '../privacyMasker.fp.js';

describe('Go-Live Guards (AEG-043-P & Trakheesi)', () => {
  it('blocks publishing when Trakheesi permit is missing or expired, and allows valid future permits', () => {
    const now = new Date('2026-12-01T00:00:00Z');
    expect(evaluateTrakheesiPublishability({ trakheesiPermitNo: null }, now).allowed).toBe(false);
    expect(
      evaluateTrakheesiPublishability(
        { trakheesiPermitNo: 'TRK-123', trakheesiExpiryDate: '2026-11-01T00:00:00Z' },
        now
      ).reason
    ).toBe('TRAKHEESI_PERMIT_EXPIRED');
    expect(
      evaluateTrakheesiPublishability(
        { trakheesiPermitNo: 'TRK-123', trakheesiExpiryDate: '2027-06-01T00:00:00Z', status: 'available', statusCode: 1 },
        now
      ).allowed
    ).toBe(true);
  });

  it('masks all private unit/plot/DEWA/owner fields from public DTOs', () => {
    const masked = maskPublicPropertyDto({
      id: 'p1',
      title: '3BR Villa Camelia',
      doorNumber: 'D-101',
      plotNumber: 'PLT-99',
      sdNumber: 'SD-88',
      municipalityNo: 'MUN-77',
      dewaPremiseNo: 'DEWA-66',
      ownerPhone: '+971505760056',
      landlordId: 'L-1',
    }) as Record<string, unknown>;

    expect(masked.title).toBe('3BR Villa Camelia');
    expect(masked.doorNumber).toBeUndefined();
    expect(masked.plotNumber).toBeUndefined();
    expect(masked.sdNumber).toBeUndefined();
    expect(masked.municipalityNo).toBeUndefined();
    expect(masked.dewaPremiseNo).toBeUndefined();
    expect(masked.ownerPhone).toBeUndefined();
    expect(masked.landlordId).toBeUndefined();
  });
});
