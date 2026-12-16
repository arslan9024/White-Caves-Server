import { describe, expect, it } from 'vitest';
import { selectHealthyDispatchSim, type DispatchSimCandidate } from './fleetDispatchSelector.fp.js';

// 2026-12-16T12:00:00+04:00 (GST) -> within 09:30-19:30 GST
const IN_WINDOW_MS = Date.parse('2026-12-16T08:00:00.000Z');
// 2026-12-16T21:00:00+04:00 (GST) -> outside 09:30-19:30 GST (curfew active)
const CURFEW_MS = Date.parse('2026-12-16T17:00:00.000Z');

describe('fleetDispatchSelector.fp', () => {
  it('blocks dispatch during 09:30-19:30 GST curfew', () => {
    const sims: DispatchSimCandidate[] = [
      { simId: '***0636', status: 'READY', pacingMode: 'STANDARD', sentToday: 0, dailyLimit: 40, nextEligibleAtMs: 0 },
    ];
    const res = selectHealthyDispatchSim(sims, CURFEW_MS);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe('CURFEW_ACTIVE');
    }
  });

  it('excludes UNDER_REVIEW and ranks by lowest quota utilization then earliest nextEligibleAtMs', () => {
    const sims: DispatchSimCandidate[] = [
      { simId: '***6136', status: 'UNDER_REVIEW', pacingMode: 'UNDER_REVIEW', sentToday: 0, dailyLimit: 0, nextEligibleAtMs: 0 },
      { simId: '***6636', status: 'READY', pacingMode: 'PROBATION_2X_STRICT', sentToday: 10, dailyLimit: 20, nextEligibleAtMs: 100 },
      { simId: '***9886', status: 'READY', pacingMode: 'STANDARD', sentToday: 10, dailyLimit: 40, nextEligibleAtMs: 500 },
      { simId: '***0636', status: 'READY', pacingMode: 'STANDARD', sentToday: 10, dailyLimit: 40, nextEligibleAtMs: 200 },
    ];

    const res = selectHealthyDispatchSim(sims, IN_WINDOW_MS);
    expect(res.ok).toBe(true);
    if (res.ok) {
      // ***0636 and ***9886 both have 10/40 = 0.25 utilization; ***0636 has earlier nextEligibleAtMs (200 < 500)
      expect(res.sim.simId).toBe('***0636');
      expect(res.utilization).toBe(0.25);
      expect(res.reservationToken).toContain('***0636');
    }
  });

  it('returns ALL_COOLDOWN_ACTIVE with earliestNextEligibleAtMs when all eligible SIMs are cooling down', () => {
    const sims: DispatchSimCandidate[] = [
      { simId: '***0636', status: 'READY', pacingMode: 'STANDARD', sentToday: 5, dailyLimit: 40, nextEligibleAtMs: IN_WINDOW_MS + 60_000 },
      { simId: '***9886', status: 'READY', pacingMode: 'STANDARD', sentToday: 5, dailyLimit: 40, nextEligibleAtMs: IN_WINDOW_MS + 20_000 },
    ];

    const res = selectHealthyDispatchSim(sims, IN_WINDOW_MS);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe('ALL_COOLDOWN_ACTIVE');
      expect(res.earliestNextEligibleAtMs).toBe(IN_WINDOW_MS + 20_000);
    }
  });
});
