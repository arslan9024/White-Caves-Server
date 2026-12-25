import { describe, expect, it } from 'vitest';
import {
  applyJitter20Percent,
  evaluateAlternatingHourShift,
  evaluateGstScheduleGuard,
  getGstHour,
} from './gstScheduleGuard.fp.js';

describe('gstScheduleGuard.fp', () => {
  it('evaluates Asia/Dubai GST hour and window', () => {
    // 2026-12-25T10:00:00Z = 14:00 GST (Asia/Dubai is UTC+4)
    const date = new Date('2026-12-25T10:00:00.000Z');
    expect(getGstHour(date)).toBe(14);
    const decision = evaluateGstScheduleGuard(date, 8, 22);
    expect(decision.isAllowed).toBe(true);
    expect(decision.gstHour).toBe(14);
  });

  it('enforces alternating hour shift for secondary SIMs', () => {
    expect(evaluateAlternatingHourShift(0, 14)).toBe(true);
    expect(evaluateAlternatingHourShift(0, 15)).toBe(true);
    expect(evaluateAlternatingHourShift(2, 14)).toBe(true);
    expect(evaluateAlternatingHourShift(2, 15)).toBe(false);
    expect(evaluateAlternatingHourShift(1, 15)).toBe(true);
  });

  it('applies ±20% jitter', () => {
    expect(applyJitter20Percent(1000, 0)).toBe(800);
    expect(applyJitter20Percent(1000, 1)).toBe(1200);
    expect(applyJitter20Percent(1000, 0.5)).toBe(1000);
  });
});
