import { describe, expect, it } from 'vitest';
import {
  BASE_BOOT_COOLDOWN_MS,
  BOOT_COOLDOWN_JITTER_MS,
  computeJitteredBootCooldownMs,
  computeSimExponentialBackoffMs,
  evaluateHostBootAdmission,
  MASTER_SESSION_ID,
  sortBootCandidatesMasterFirst,
} from './fleetBootPolicy.fp.js';

describe('fleetBootPolicy.fp', () => {
  it('sorts session-master first regardless of input order', () => {
    const sorted = sortBootCandidatesMasterFirst([
      { phoneDigits: '971563616136', priority: 1 },
      { phoneDigits: MASTER_SESSION_ID, priority: 99 },
      { phoneDigits: '971505110636', priority: 2 },
    ]);
    expect(sorted.map((c) => c.phoneDigits)).toEqual([
      MASTER_SESSION_ID,
      '971563616136',
      '971505110636',
    ]);
  });

  it('computes jittered boot cooldown within 8s..12s', () => {
    expect(computeJitteredBootCooldownMs(() => 0)).toBe(BASE_BOOT_COOLDOWN_MS);
    expect(computeJitteredBootCooldownMs(() => 0.999999)).toBe(
      BASE_BOOT_COOLDOWN_MS + BOOT_COOLDOWN_JITTER_MS - 1,
    );
  });

  it('enforces host RAM and CPU admission thresholds', () => {
    expect(
      evaluateHostBootAdmission({ freeRamMb: 256, totalRamMb: 4096, loadAvg1m: 1, cpuCount: 4 }),
    ).toMatchObject({ admitted: false, reason: 'LOW_RAM' });

    expect(
      evaluateHostBootAdmission({ freeRamMb: 2048, totalRamMb: 4096, loadAvg1m: 3.9, cpuCount: 4 }),
    ).toMatchObject({ admitted: false, reason: 'HIGH_CPU' });

    expect(
      evaluateHostBootAdmission({ freeRamMb: 2048, totalRamMb: 4096, loadAvg1m: 1.5, cpuCount: 4 }),
    ).toMatchObject({ admitted: true });
  });

  it('computes capped exponential backoff', () => {
    const d0 = computeSimExponentialBackoffMs(0, 5_000, 300_000, () => 0);
    const d3 = computeSimExponentialBackoffMs(3, 5_000, 300_000, () => 0);
    const d20 = computeSimExponentialBackoffMs(20, 5_000, 300_000, () => 0);
    expect(d0).toBe(5_000);
    expect(d3).toBe(40_000);
    expect(d20).toBe(300_000);
  });
});
