import { describe, it, expect } from 'vitest';
import { getEjariExpiryAlert } from './ejariExpiryAlerts.fp.js';

describe('ejariExpiryAlerts.fp — 90d/60d/30d/7d Expiry Windows', () => {
  const now = new Date('2026-12-01T00:00:00Z');

  it('classifies 90d, 60d, 30d, 7d, EXPIRED, and OK windows', () => {
    expect(getEjariExpiryAlert('2027-02-20T00:00:00Z', now).window).toBe('90D');
    expect(getEjariExpiryAlert('2027-01-20T00:00:00Z', now).window).toBe('60D');
    expect(getEjariExpiryAlert('2026-12-20T00:00:00Z', now).window).toBe('30D');
    expect(getEjariExpiryAlert('2026-12-05T00:00:00Z', now).window).toBe('7D');
    expect(getEjariExpiryAlert('2026-11-30T00:00:00Z', now).window).toBe('EXPIRED');
    expect(getEjariExpiryAlert('2027-06-01T00:00:00Z', now)).toMatchObject({ window: 'OK', shouldAlert: false });
  });
});
