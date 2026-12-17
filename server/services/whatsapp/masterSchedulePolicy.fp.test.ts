import { describe, expect, it } from 'vitest';
import {
  computeWakeUpWarmUpDelayMs,
  DEFAULT_MASTER_SCHEDULE_CONFIG,
  evaluateMasterSchedule,
  loadMasterScheduleConfigFromEnv,
} from './masterSchedulePolicy.fp.js';

function gstIsoToMs(isoWithoutOffset: string): number {
  return Date.parse(`${isoWithoutOffset}+04:00`);
}

describe('masterSchedulePolicy.fp (08:00–20:00 GST + Rest Windows)', () => {
  it('enforces NIGHT_REST before 08:00 GST and at/after 20:00 GST', () => {
    const beforeEight = evaluateMasterSchedule(gstIsoToMs('2026-12-17T07:59:59'));
    expect(beforeEight.scheduleState).toBe('NIGHT_REST');
    expect(beforeEight.isWorkAllowed).toBe(false);
    expect(beforeEight.nextTransitionAtGst).toBe('2026-12-17T08:00:00+04:00');

    const atTwenty = evaluateMasterSchedule(gstIsoToMs('2026-12-17T20:00:00'));
    expect(atTwenty.scheduleState).toBe('NIGHT_REST');
    expect(atTwenty.isWorkAllowed).toBe(false);
    expect(atTwenty.nextTransitionAtGst).toBe('2026-12-18T08:00:00+04:00');
  });

  it('allows ACTIVE_WORK at 08:00 GST and enforces DAY_BREAK 13:00–14:00 GST (Sat–Thu)', () => {
    const atEight = evaluateMasterSchedule(gstIsoToMs('2026-12-17T08:00:00')); // Thursday
    expect(atEight.scheduleState).toBe('ACTIVE_WORK');
    expect(atEight.isWorkAllowed).toBe(true);
    expect(atEight.nextTransitionAtGst).toBe('2026-12-17T13:00:00+04:00');

    const duringBreak = evaluateMasterSchedule(gstIsoToMs('2026-12-17T13:30:00'));
    expect(duringBreak.scheduleState).toBe('DAY_BREAK');
    expect(duringBreak.isWorkAllowed).toBe(false);
    expect(duringBreak.nextTransitionAtGst).toBe('2026-12-17T14:00:00+04:00');

    const afterBreak = evaluateMasterSchedule(gstIsoToMs('2026-12-17T14:00:00'));
    expect(afterBreak.scheduleState).toBe('ACTIVE_WORK');
    expect(afterBreak.isWorkAllowed).toBe(true);
    expect(afterBreak.nextTransitionAtGst).toBe('2026-12-17T20:00:00+04:00');
  });

  it('enforces Friday JUMMAH_BREAK 12:30–14:30 GST', () => {
    const fridayBefore = evaluateMasterSchedule(gstIsoToMs('2026-12-18T12:29:00')); // Friday
    expect(fridayBefore.scheduleState).toBe('ACTIVE_WORK');
    expect(fridayBefore.isWorkAllowed).toBe(true);
    expect(fridayBefore.isFriday).toBe(true);
    expect(fridayBefore.nextTransitionAtGst).toBe('2026-12-18T12:30:00+04:00');

    const fridayJummah = evaluateMasterSchedule(gstIsoToMs('2026-12-18T12:30:00'));
    expect(fridayJummah.scheduleState).toBe('JUMMAH_BREAK');
    expect(fridayJummah.isWorkAllowed).toBe(false);
    expect(fridayJummah.nextTransitionAtGst).toBe('2026-12-18T14:30:00+04:00');

    const fridayAfter = evaluateMasterSchedule(gstIsoToMs('2026-12-18T14:30:00'));
    expect(fridayAfter.scheduleState).toBe('ACTIVE_WORK');
    expect(fridayAfter.isWorkAllowed).toBe(true);
  });

  it('supports MANUAL_OVERRIDE from env and computes 30s–120s warm-up delay', () => {
    const cfg = loadMasterScheduleConfigFromEnv({ MASTER_SCHEDULE_OVERRIDE: 'ACTIVE_WORK' });
    const res = evaluateMasterSchedule(gstIsoToMs('2026-12-17T23:00:00'), cfg);
    expect(res.scheduleState).toBe('MANUAL_OVERRIDE');
    expect(res.isWorkAllowed).toBe(true);

    expect(computeWakeUpWarmUpDelayMs(() => 0, DEFAULT_MASTER_SCHEDULE_CONFIG)).toBe(30_000);
    expect(computeWakeUpWarmUpDelayMs(() => 1, DEFAULT_MASTER_SCHEDULE_CONFIG)).toBe(120_000);
  });
});
