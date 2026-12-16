import { describe, expect, it } from 'vitest';
import { selectHealthyDispatchSim, type DispatchSimCandidate } from './fleetRouting.fp.js';

// 12:00 GST = 08:00 UTC (inside 09:00-21:00 GST window)
const NOON_GST_MS = Date.UTC(2026, 11, 16, 8, 0, 0);
// 22:00 GST = 18:00 UTC (outside 09:00-21:00 GST window -> curfew active)
const NIGHT_GST_MS = Date.UTC(2026, 11, 16, 18, 0, 0);

describe('fleetRouting.fp', () => {
  it('reroutes away from UNDER_REVIEW, PAUSED, AUTH_EXPIRED, and NEEDS_PAIRING onto READY pool SIMs', () => {
    const candidates: DispatchSimCandidate[] = [
      { simId: 'sim-review', status: 'UNDER_REVIEW', sentToday: 0, dailyLimit: 0 },
      { simId: 'sim-paused', status: 'PAUSED', sentToday: 2, dailyLimit: 40 },
      { simId: 'sim-expired', status: 'AUTH_EXPIRED', sentToday: 1, dailyLimit: 40 },
      { simId: 'sim-pairing', status: 'NEEDS_PAIRING', sentToday: 0, dailyLimit: 40 },
      { simId: 'sim-ready-busy', status: 'READY', sentToday: 18, dailyLimit: 40 },
      { simId: 'sim-ready-fresh', status: 'READY', sentToday: 4, dailyLimit: 40 },
    ];

    const decision = selectHealthyDispatchSim(candidates, {
      preferredSimId: 'sim-review',
      nowMs: NOON_GST_MS,
    });

    expect(decision.selectedSimId).toBe('sim-ready-fresh');
    expect(decision.rerouted).toBe(true);
    expect(decision.reason).toBe('FAILOVER_REROUTED');
  });

  it('defers dispatch without dropping jobs during GST curfew', () => {
    const candidates: DispatchSimCandidate[] = [
      { simId: 'sim-ready', status: 'READY', sentToday: 0, dailyLimit: 40 },
    ];

    const decision = selectHealthyDispatchSim(candidates, {
      nowMs: NIGHT_GST_MS,
    });

    expect(decision.selectedSimId).toBeNull();
    expect(decision.reason).toBe('CURFEW_ACTIVE');
    expect(decision.nextRetryAtMs).toBeGreaterThan(NIGHT_GST_MS);
  });

  it('respects daily/hourly caps and cooldowns', () => {
    const candidates: DispatchSimCandidate[] = [
      { simId: 'sim-capped', status: 'READY', sentToday: 40, dailyLimit: 40 },
      {
        simId: 'sim-cooldown',
        status: 'READY',
        sentToday: 5,
        dailyLimit: 40,
        nextEligibleAtMs: NOON_GST_MS + 30_000,
      },
    ];

    const decision = selectHealthyDispatchSim(candidates, {
      nowMs: NOON_GST_MS,
    });

    expect(decision.selectedSimId).toBeNull();
    expect(decision.reason).toBe('COOLDOWN_OR_CAP');
    expect(decision.nextRetryAtMs).toBe(NOON_GST_MS + 30_000);
  });
});
