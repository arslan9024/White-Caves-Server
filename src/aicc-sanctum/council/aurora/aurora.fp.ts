// src/aicc-sanctum/council/aurora/aurora.fp.ts (< 350 lines | AEG-042)
import type { EulerBenchmarkMetrics } from './aurora.types';
import { AURORA_EULER_MAX_MS } from './aurora.constants';

export function isEulerGatePassing(metrics: EulerBenchmarkMetrics): boolean {
  return metrics.passed && metrics.durationMs < AURORA_EULER_MAX_MS;
}
