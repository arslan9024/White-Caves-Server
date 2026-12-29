import { describe, expect, it } from 'vitest';
import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';
import {
  applyJitter20Percent,
  evaluateAlternatingHourShift,
  evaluateAlternatingHourShiftByPhone,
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

  it('does not treat first secondary SIM as Master when Master is absent from orderedAccounts', () => {
    const withMaster = [
      { phoneDigits: FLEET_MASTER_PHONE_DIGITS },
      { phoneDigits: '971505110636' },
      { phoneDigits: '971563616136' },
    ];
    expect(evaluateAlternatingHourShiftByPhone(withMaster, FLEET_MASTER_PHONE_DIGITS, 14)).toBe(true);
    expect(evaluateAlternatingHourShiftByPhone(withMaster, '971505110636', 14)).toBe(false);
    expect(evaluateAlternatingHourShiftByPhone(withMaster, '971505110636', 15)).toBe(true);
    expect(evaluateAlternatingHourShiftByPhone(withMaster, '971563616136', 14)).toBe(true);

    const withoutMaster = [
      { phoneDigits: '971505110636' },
      { phoneDigits: '971563616136' },
    ];
    expect(evaluateAlternatingHourShiftByPhone(withoutMaster, '971505110636', 14)).toBe(false);
    expect(evaluateAlternatingHourShiftByPhone(withoutMaster, '971505110636', 15)).toBe(true);
    expect(evaluateAlternatingHourShiftByPhone(withoutMaster, '971563616136', 14)).toBe(true);
    expect(evaluateAlternatingHourShiftByPhone(withoutMaster, '971589969886', 14)).toBe(false);
  });

  it('applies ±20% jitter', () => {
    expect(applyJitter20Percent(1000, 0)).toBe(800);
    expect(applyJitter20Percent(1000, 1)).toBe(1200);
    expect(applyJitter20Percent(1000, 0.5)).toBe(1000);
  });
});
