import { describe, it, expect } from 'vitest';
import {
  acquirePheromoneThreadLock,
  applyHumanTakeoverRepellent,
  canAgentDispatchOnThread,
  computeAllDepartmentsHomeostasis,
  computeCodebaseHotspotHomeostasis,
  HEBBIAN_MAX_WEIGHT,
  HEBBIAN_MIN_WEIGHT,
  MD_HUMAN_TAKEOVER_REPELLENT_MS,
  SANCTUM_12_DEPARTMENT_CODES,
  updateHebbianSynapse,
} from './sanctumNidMesh.fp.js';

describe('sanctumNidMesh.fp (AEG-046)', () => {
  it('reinforces Hebbian synaptic weights on success and decays on failure within [0.10, 1.00]', () => {
    const reinforced = updateHebbianSynapse({ currentWeight: 0.75, outcome: 'SUCCESS' });
    expect(reinforced).toBeGreaterThan(0.75);
    expect(reinforced).toBeLessThanOrEqual(HEBBIAN_MAX_WEIGHT);

    const saturated = updateHebbianSynapse({ currentWeight: 0.99, outcome: 'SUCCESS' });
    expect(saturated).toBe(HEBBIAN_MAX_WEIGHT);

    const decayed = updateHebbianSynapse({ currentWeight: 0.5, outcome: 'FAILURE' });
    expect(decayed).toBeLessThan(0.5);
    expect(decayed).toBeGreaterThanOrEqual(HEBBIAN_MIN_WEIGHT);

    const floored = updateHebbianSynapse({ currentWeight: 0.11, outcome: 'FAILURE' });
    expect(floored).toBe(HEBBIAN_MIN_WEIGHT);
  });

  it('enforces single-owner pheromone thread locks with TTL expiry', () => {
    const t0 = 1_700_000_000_000;
    const first = acquirePheromoneThreadLock(undefined, 'thread-971501234567', 'linda', t0, 60_000);
    expect(first.acquired).toBe(true);
    expect(first.lock.ownerAgentId).toBe('linda');

    // Another agent cannot steal the lock before TTL expires
    const rival = acquirePheromoneThreadLock(first.lock, 'thread-971501234567', 'daisy', t0 + 10_000, 60_000);
    expect(rival.acquired).toBe(false);
    expect(rival.reason).toBe('LOCKED_BY_OTHER_AGENT');
    expect(canAgentDispatchOnThread(first.lock, 'daisy', t0 + 10_000).allowed).toBe(false);
    expect(canAgentDispatchOnThread(first.lock, 'linda', t0 + 10_000).allowed).toBe(true);

    // After TTL expires, Daisy can acquire ownership
    const afterExpiry = acquirePheromoneThreadLock(first.lock, 'thread-971501234567', 'daisy', t0 + 61_000, 60_000);
    expect(afterExpiry.acquired).toBe(true);
    expect(afterExpiry.lock.ownerAgentId).toBe('daisy');
  });

  it('enforces mandatory 30-minute Human-Takeover Repellent when MD Arslan Malik replies manually', () => {
    const t0 = 1_700_000_000_000;
    const lock = applyHumanTakeoverRepellent('thread-md-1', t0, 'md-arslan-malik');

    expect(lock.humanRepellentUntilMs - t0).toBe(MD_HUMAN_TAKEOVER_REPELLENT_MS);

    // Blocked at +29m59s
    const midWindow = canAgentDispatchOnThread(lock, 'linda', t0 + 29 * 60 * 1000 + 59_000);
    expect(midWindow.allowed).toBe(false);
    expect(midWindow.repelledByHumanTakeover).toBe(true);
    expect(midWindow.reason).toBe('HUMAN_TAKEOVER_REPELLENT_30M');

    const lockAttempt = acquirePheromoneThreadLock(lock, 'thread-md-1', 'zoe', t0 + 5 * 60 * 1000);
    expect(lockAttempt.acquired).toBe(false);
    expect(lockAttempt.reason).toBe('HUMAN_TAKEOVER_REPELLENT_30M');

    // Unblocked strictly at/after 30 minutes
    const after30Min = canAgentDispatchOnThread(lock, 'linda', t0 + MD_HUMAN_TAKEOVER_REPELLENT_MS);
    expect(after30Min.allowed).toBe(true);
    expect(after30Min.repelledByHumanTakeover).toBe(false);
  });

  it('computes GREEN/AMBER/RED Homeostasis across all 12 departments and codebase hotspots', () => {
    // 10:00 UTC = 14:00 Asia/Dubai (business hours)
    const dubaiAfternoon = Date.UTC(2026, 11, 3, 10, 0, 0);
    const depts = computeAllDepartmentsHomeostasis(
      {
        leasing: { apiErrorRate: 0.01, tokenBurnRatio: 0.8, slaRatio: 0.4, nowMs: dubaiAfternoon },
        compliance: { apiErrorRate: 0.2, tokenBurnRatio: 0.3, slaRatio: 1.2, nowMs: dubaiAfternoon },
      },
      { apiErrorRate: 0.01, tokenBurnRatio: 0.2, whatsappSocketsHealthy: true, nowMs: dubaiAfternoon },
    );

    expect(depts).toHaveLength(12);
    expect(depts.map((d) => d.departmentCode)).toEqual([...SANCTUM_12_DEPARTMENT_CODES]);
    expect(depts.find((d) => d.departmentCode === 'sales')?.band).toBe('GREEN');
    expect(depts.find((d) => d.departmentCode === 'leasing')?.band).toBe('AMBER');
    expect(depts.find((d) => d.departmentCode === 'compliance')?.band).toBe('RED');

    const greenHotspot = computeCodebaseHotspotHomeostasis({
      hotspotPath: 'server/services/nid/nidOrchestrator.service.ts',
      lineCount: 210,
      tsErrorCount: 0,
    });
    expect(greenHotspot.band).toBe('GREEN');

    const amberHotspot = computeCodebaseHotspotHomeostasis({
      hotspotPath: 'server/services/whatsapp/metaAPI.ts',
      lineCount: 315,
      tsErrorCount: 0,
    });
    expect(amberHotspot.band).toBe('AMBER');

    const redHotspot = computeCodebaseHotspotHomeostasis({
      hotspotPath: 'server/legacy/monolith.ts',
      lineCount: 360,
      tsErrorCount: 1,
    });
    expect(redHotspot.band).toBe('RED');
  });
});
