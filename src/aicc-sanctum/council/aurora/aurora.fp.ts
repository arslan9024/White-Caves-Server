// src/aicc-sanctum/council/aurora/aurora.fp.ts (< 350 lines | AEG-042)
import { AURORA_EULER_MAX_MS, AURORA_META, COMPLEXITY_RANK, ERR_CODES } from './aurora.constants';
import type { EulerBenchmarkMetrics, EulerProof } from './aurora.types';

export interface GuardVerdict {
  readonly ok: boolean;
  readonly code?: string;
}

export function validateProofComplexity(proof: EulerProof, inputSize: number): GuardVerdict {
  if (proof.smallCases.length < AURORA_META.MIN_SMALL_CASES) {
    return { ok: false, code: ERR_CODES.INSUFFICIENT_CASES };
  }
  if (inputSize >= 100_000 && COMPLEXITY_RANK[proof.timeBound] >= COMPLEXITY_RANK['O(N^2)']) {
    return { ok: false, code: ERR_CODES.BRUTE_FORCE_REJECTED };
  }
  return { ok: true };
}

export function validateExecutionGate(elapsedMs: number): GuardVerdict {
  if (elapsedMs > AURORA_META.MAX_EXECUTION_MS) {
    return { ok: false, code: ERR_CODES.LATENCY_BREACH };
  }
  return { ok: true };
}

export function isEulerGatePassing(metrics: EulerBenchmarkMetrics): boolean {
  return metrics.passed && metrics.durationMs < AURORA_EULER_MAX_MS;
}
