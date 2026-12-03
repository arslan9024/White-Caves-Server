import { describe, expect, it } from 'vitest';
import {
  acquirePheromoneLock,
  applyHumanTakeoverRepellent,
  clampHebbianWeight,
  computeHomeostasis,
  HUMAN_TAKEOVER_REPELLENT_MS,
  updateHebbianWeight,
} from '../sanctumNidMesh.fp';

describe('sanctumNidMesh.fp', () => {
  it('clamps Hebbian weights between 0.10 and 1.00', () => {
    expect(clampHebbianWeight(0.01)).toBe(0.1);
    expect(clampHebbianWeight(1.5)).toBe(1.0);
    expect(updateHebbianWeight(0.5, 'SUCCESS', 0.1)).toBe(0.6);
    expect(updateHebbianWeight(0.12, 'FAILURE', 0.1)).toBe(0.1);
  });

  it('enforces single-owner pheromone lock and 30-min human takeover repellent', () => {
    const t0 = 1_000_000;
    const first = acquirePheromoneLock(null, 'thread-1', 'ZOE-MGR-02-01', t0);
    expect(first.granted).toBe(true);

    const blockedOther = acquirePheromoneLock(first.lock, 'thread-1', 'ZOE-MGR-02-02', t0 + 1000);
    expect(blockedOther.granted).toBe(false);
    expect(blockedOther.reason).toBe('THREAD_LOCKED_BY_OTHER_AGENT');

    const takeover = applyHumanTakeoverRepellent(first.lock, 'thread-1', t0 + 2000);
    const blockedByHuman = acquirePheromoneLock(takeover, 'thread-1', 'ZOE-MGR-02-01', t0 + 10_000);
    expect(blockedByHuman.granted).toBe(false);
    expect(blockedByHuman.reason).toBe('HUMAN_TAKEOVER_REPELLENT_ACTIVE');

    const after30Min = acquirePheromoneLock(takeover, 'thread-1', 'ZOE-MGR-02-01', t0 + 2000 + HUMAN_TAKEOVER_REPELLENT_MS + 1);
    expect(after30Min.granted).toBe(true);
  });

  it('computes Homeostasis GREEN/AMBER/RED', () => {
    expect(computeHomeostasis({ errorRatePct: 1, queueDepth: 5, avgLatencyMs: 200 })).toBe('GREEN');
    expect(computeHomeostasis({ errorRatePct: 6, queueDepth: 10, avgLatencyMs: 200 })).toBe('AMBER');
    expect(computeHomeostasis({ errorRatePct: 20, queueDepth: 10, avgLatencyMs: 200 })).toBe('RED');
  });
});
