import { describe, it, expect } from 'vitest';
import {
  acquirePheromoneLock,
  applyHumanTakeoverRepellent,
  computeHomeostasis,
  HEBBIAN_MAX,
  HEBBIAN_MIN,
  HUMAN_TAKEOVER_REPELLENT_MS,
  updateHebbianWeight,
} from './sanctumNidMesh.fp.js';

describe('sanctumNidMesh.fp (AEG-046)', () => {
  it('reinforces Hebbian synaptic weights on success and decays on failure within [0.10, 1.00]', () => {
    const reinforced = updateHebbianWeight(0.75, 'SUCCESS');
    expect(reinforced).toBeGreaterThan(0.75);
    expect(reinforced).toBeLessThanOrEqual(HEBBIAN_MAX);

    const saturated = updateHebbianWeight(0.99, 'SUCCESS');
    expect(saturated).toBe(HEBBIAN_MAX);

    const decayed = updateHebbianWeight(0.5, 'FAILURE');
    expect(decayed).toBeLessThan(0.5);
    expect(decayed).toBeGreaterThanOrEqual(HEBBIAN_MIN);

    const floored = updateHebbianWeight(0.11, 'FAILURE');
    expect(floored).toBe(HEBBIAN_MIN);
  });

  it('enforces single-owner pheromone thread locks with TTL expiry', () => {
    const t0 = 1_700_000_000_000;
    const first = acquirePheromoneLock(null, 'thread-971501234567', 'linda', t0, 60_000);
    expect(first.granted).toBe(true);
    expect(first.lock?.ownerAgentId).toBe('linda');

    // Another agent cannot steal the lock before TTL expires
    const rival = acquirePheromoneLock(first.lock, 'thread-971501234567', 'daisy', t0 + 10_000, 60_000);
    expect(rival.granted).toBe(false);
    expect(rival.reason).toBe('THREAD_LOCKED_BY_OTHER_AGENT');

    // After TTL expires, Daisy can acquire ownership
    const afterExpiry = acquirePheromoneLock(first.lock, 'thread-971501234567', 'daisy', t0 + 61_000, 60_000);
    expect(afterExpiry.granted).toBe(true);
    expect(afterExpiry.lock?.ownerAgentId).toBe('daisy');
  });

  it('enforces mandatory 30-minute Human-Takeover Repellent when MD Arslan Malik replies manually', () => {
    const t0 = 1_700_000_000_000;
    const lock = applyHumanTakeoverRepellent(null, 'thread-md-1', t0);

    expect((lock.humanTakeoverUntilMs ?? 0) - t0).toBe(HUMAN_TAKEOVER_REPELLENT_MS);

    const lockAttempt = acquirePheromoneLock(lock, 'thread-md-1', 'zoe', t0 + 5 * 60 * 1000);
    expect(lockAttempt.granted).toBe(false);
    expect(lockAttempt.reason).toBe('HUMAN_TAKEOVER_REPELLENT_ACTIVE');

    // Unblocked strictly at/after 30 minutes
    const after30Min = acquirePheromoneLock(lock, 'thread-md-1', 'linda', t0 + HUMAN_TAKEOVER_REPELLENT_MS);
    expect(after30Min.granted).toBe(true);
  });

  it('computes GREEN/AMBER/RED Homeostasis from metrics', () => {
    expect(computeHomeostasis({ errorRatePct: 1, queueDepth: 5, avgLatencyMs: 250 })).toBe('GREEN');
    expect(computeHomeostasis({ errorRatePct: 6, queueDepth: 10, avgLatencyMs: 300 })).toBe('AMBER');
    expect(computeHomeostasis({ errorRatePct: 20, queueDepth: 10, avgLatencyMs: 300 })).toBe('RED');
  });
});
