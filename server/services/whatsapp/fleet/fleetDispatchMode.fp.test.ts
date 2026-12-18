import { describe, expect, it } from 'vitest';
import {
  resolveFleetDispatchMode,
  resolveFleetDispatchStatus,
} from './fleetDispatchMode.fp.js';

describe('fleetDispatchMode.fp', () => {
  // 10:00 GST = 06:00 UTC (inside 08:00-20:00 active window)
  const activeGst = new Date('2026-12-18T06:00:00.000Z');
  // 14:00 GST = 10:00 UTC (inside 13:30-15:00 midday break)
  const breakGst = new Date('2026-12-18T10:00:00.000Z');
  // 22:30 GST = 18:30 UTC (after 20:00 GST curfew)
  const nightGst = new Date('2026-12-18T18:30:00.000Z');

  it('returns UNDER_REVIEW regardless of readiness or clock', () => {
    expect(resolveFleetDispatchMode(true, true, activeGst)).toBe('UNDER_REVIEW');
    expect(resolveFleetDispatchMode(false, true, nightGst)).toBe('UNDER_REVIEW');
  });

  it('returns OFFLINE when not ready and not under review', () => {
    expect(resolveFleetDispatchMode(false, false, activeGst)).toBe('OFFLINE');
    expect(resolveFleetDispatchMode(false, false, nightGst)).toBe('OFFLINE');
  });

  it('returns DISPATCHING when READY during 08:00-20:00 GST active hours', () => {
    expect(resolveFleetDispatchMode(true, false, activeGst)).toBe('DISPATCHING');
    const status = resolveFleetDispatchStatus(true, false, activeGst);
    expect(status.mode).toBe('DISPATCHING');
    expect(status.isOutreachAllowed).toBe(true);
    expect(status.nextDispatchWindowLabel).toBe('ACTIVE');
  });

  it('returns STANDBY_CURFEW during 13:30-15:00 GST midday break with 15:00 GST next window', () => {
    expect(resolveFleetDispatchMode(true, false, breakGst)).toBe('STANDBY_CURFEW');
    const status = resolveFleetDispatchStatus(true, false, breakGst);
    expect(status.mode).toBe('STANDBY_CURFEW');
    expect(status.isOutreachAllowed).toBe(false);
    expect(status.nextDispatchWindowLabel).toBe('15:00 GST');
  });

  it('returns STANDBY_CURFEW during night curfew with 08:00 GST next window', () => {
    expect(resolveFleetDispatchMode(true, false, nightGst)).toBe('STANDBY_CURFEW');
    const status = resolveFleetDispatchStatus(true, false, nightGst);
    expect(status.mode).toBe('STANDBY_CURFEW');
    expect(status.isOutreachAllowed).toBe(false);
    expect(status.nextDispatchWindowLabel).toBe('08:00 GST');
  });
});
