/**
 * Sanctum NID Mesh — Pure FP (AEG-046)
 * Hebbian synaptic routing (0.10-1.00), single-owner pheromone thread locks,
 * 30-minute Human-Takeover Repellent, and Homeostasis (GREEN/AMBER/RED).
 */

export const HEBBIAN_MIN = 0.1;
export const HEBBIAN_MAX = 1.0;
export const HUMAN_TAKEOVER_REPELLENT_MS = 30 * 60 * 1000;

export type HomeostasisState = 'GREEN' | 'AMBER' | 'RED';

export interface PheromoneThreadLock {
  readonly threadId: string;
  readonly ownerAgentId: string;
  readonly acquiredAtMs: number;
  readonly ttlMs: number;
  readonly humanTakeoverUntilMs: number | null;
}

export function clampHebbianWeight(weight: number): number {
  if (!Number.isFinite(weight)) return HEBBIAN_MIN;
  return Math.round(Math.min(HEBBIAN_MAX, Math.max(HEBBIAN_MIN, weight)) * 1000) / 1000;
}

export function updateHebbianWeight(currentWeight: number, outcome: 'SUCCESS' | 'FAILURE', step = 0.05): number {
  const delta = outcome === 'SUCCESS' ? Math.abs(step) : -Math.abs(step);
  return clampHebbianWeight(currentWeight + delta);
}

export function acquirePheromoneLock(
  existing: PheromoneThreadLock | null,
  threadId: string,
  agentId: string,
  nowMs: number,
  ttlMs = 15 * 60 * 1000,
): { readonly granted: boolean; readonly lock: PheromoneThreadLock | null; readonly reason: string } {
  if (existing && existing.humanTakeoverUntilMs !== null && nowMs < existing.humanTakeoverUntilMs) {
    return {
      granted: false,
      lock: existing,
      reason: 'HUMAN_TAKEOVER_REPELLENT_ACTIVE',
    };
  }
  if (existing && existing.ownerAgentId !== agentId && nowMs < existing.acquiredAtMs + existing.ttlMs) {
    return {
      granted: false,
      lock: existing,
      reason: 'THREAD_LOCKED_BY_OTHER_AGENT',
    };
  }
  return {
    granted: true,
    lock: {
      threadId,
      ownerAgentId: agentId,
      acquiredAtMs: nowMs,
      ttlMs,
      humanTakeoverUntilMs: existing?.humanTakeoverUntilMs ?? null,
    },
    reason: 'ACQUIRED',
  };
}

export function applyHumanTakeoverRepellent(
  existing: PheromoneThreadLock | null,
  threadId: string,
  nowMs: number,
): PheromoneThreadLock {
  return {
    threadId,
    ownerAgentId: existing?.ownerAgentId ?? 'MD-01',
    acquiredAtMs: nowMs,
    ttlMs: HUMAN_TAKEOVER_REPELLENT_MS,
    humanTakeoverUntilMs: nowMs + HUMAN_TAKEOVER_REPELLENT_MS,
  };
}

export function computeHomeostasis(metrics: {
  readonly errorRatePct: number;
  readonly queueDepth: number;
  readonly avgLatencyMs: number;
}): HomeostasisState {
  if (metrics.errorRatePct >= 15 || metrics.queueDepth >= 100 || metrics.avgLatencyMs >= 5000) {
    return 'RED';
  }
  if (metrics.errorRatePct >= 5 || metrics.queueDepth >= 30 || metrics.avgLatencyMs >= 2000) {
    return 'AMBER';
  }
  return 'GREEN';
}
