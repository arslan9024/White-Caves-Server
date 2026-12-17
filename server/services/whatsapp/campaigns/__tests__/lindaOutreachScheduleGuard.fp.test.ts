import { describe, expect, it } from 'vitest';
import { evaluateLindaOutreachSchedule } from '../lindaOutreachScheduleGuard.fp.js';

describe('lindaOutreachScheduleGuard.fp', () => {
  it('allows outreach during active GST hours (e.g. 10:00 GST = 06:00 UTC)', () => {
    const decision = evaluateLindaOutreachSchedule(new Date('2026-12-17T06:00:00.000Z'));
    expect(decision.allowed).toBe(true);
    expect(decision.reason).toMatch(/Active outreach/i);
  });

  it('pauses outreach during midday break (13:30–15:00 GST = 09:30–11:00 UTC)', () => {
    const decision = evaluateLindaOutreachSchedule(new Date('2026-12-17T10:00:00.000Z')); // 14:00 GST
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toMatch(/Midday break/i);
    expect(decision.nextWindowIso).toBe('2026-12-17T11:00:00.000Z'); // 15:00 GST
  });

  it('pauses outreach during night rest (23:00–07:30 GST)', () => {
    const decision = evaluateLindaOutreachSchedule(new Date('2026-12-17T20:00:00.000Z')); // 00:00 GST next day
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toMatch(/Night rest/i);
  });
});
