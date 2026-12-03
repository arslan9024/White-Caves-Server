import { describe, expect, it } from 'vitest';
import { evaluateListingPublishGuard } from '../listingPublishGuard.fp';
import { hasViewingBufferConflict, isDubaiQuietHours } from '../dubaiSchedulePolicy.fp';

describe('listingPublishGuard.fp & dubaiSchedulePolicy.fp', () => {
  it('blocks publishing unless AVAILABLE + valid Trakheesi + Form A SIGNED', () => {
    const future = new Date(Date.now() + 86_400_000 * 30);
    expect(
      evaluateListingPublishGuard({
        status: 'AVAILABLE',
        trakheesiPermitNo: 'TRK-998811',
        trakheesiExpiryDate: future,
        formAStatus: 'SIGNED',
      }).canPublish,
    ).toBe(true);

    const blocked = evaluateListingPublishGuard({
      status: 'RESERVED',
      trakheesiPermitNo: '',
      trakheesiExpiryDate: future,
      formAStatus: 'PENDING',
    });
    expect(blocked.canPublish).toBe(false);
    expect(blocked.reasons).toContain('STATUS_NOT_AVAILABLE:RESERVED');
    expect(blocked.reasons).toContain('MISSING_TRAKHEESI_PERMIT');
    expect(blocked.reasons).toContain('FORM_A_NOT_SIGNED:PENDING');
  });

  it('enforces Dubai quiet hours, Friday prayer window, and 45-min DH2 viewing buffers', () => {
    // 23:00 Dubai = 19:00 UTC
    expect(isDubaiQuietHours(new Date('2026-12-04T19:00:00Z')).quiet).toBe(true);
    // Friday 13:00 Dubai = 09:00 UTC (2026-12-04 is Friday)
    expect(isDubaiQuietHours(new Date('2026-12-04T09:00:00Z')).reason).toBe(
      'DUBAI_FRIDAY_PRAYER_WINDOW_12_00_TO_14_30',
    );
    // 10:00 Dubai = 06:00 UTC
    expect(isDubaiQuietHours(new Date('2026-12-04T06:00:00Z')).quiet).toBe(false);

    const base = Date.parse('2026-12-04T06:00:00Z');
    expect(hasViewingBufferConflict(base + 30 * 60 * 1000, [base])).toBe(true);
    expect(hasViewingBufferConflict(base + 45 * 60 * 1000, [base])).toBe(false);
  });
});
