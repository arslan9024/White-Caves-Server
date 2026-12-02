import { describe, it, expect } from 'vitest';
import { validateTrakheesiPermit } from './trakheesiValidator.fp.js';

describe('trakheesiValidator.fp — Trakheesi Permit & Expiry Validation', () => {
  const now = new Date('2026-12-01T00:00:00Z');

  it('accepts valid 8-14 digit permits with future expiry and rejects invalid/expired', () => {
    expect(validateTrakheesiPermit('7123456789', '2027-01-01T00:00:00Z', now).valid).toBe(true);
    expect(validateTrakheesiPermit('123', '2027-01-01T00:00:00Z', now).reason).toContain('INVALID_TRAKHEESI_FORMAT');
    expect(validateTrakheesiPermit('7123456789', '2026-11-01T00:00:00Z', now).reason).toBe('EXPIRED_TRAKHEESI_PERMIT');
  });
});
