// src/aicc-sanctum/council/aurora/aurora.bench.ts (< 350 lines | AEG-EULER)
import { modPow, sievePrimes, DinicMaxFlow } from './aurora.algo.fp';

export interface AuroraBenchmarkResult {
  readonly passed: boolean;
  readonly durationMs: number;
  readonly primesCount: number;
  readonly maxFlowResult: number;
}

export function runAuroraEulerGate(maxDurationMs = 1000): AuroraBenchmarkResult {
  const start = performance.now();
  const primes = sievePrimes(100_000);
  const pow = modPow(2n, 1_000_000n, 1_000_000_007n);
  const dinic = new DinicMaxFlow(4);
  dinic.addEdge(0, 1, 10);
  dinic.addEdge(0, 2, 5);
  dinic.addEdge(1, 3, 7);
  dinic.addEdge(2, 3, 8);
  const maxFlowResult = dinic.maxFlow(0, 3);
  const durationMs = Number((performance.now() - start).toFixed(2));
  const passed = durationMs < maxDurationMs && pow > 0n && primes.length === 9592;
  return Object.freeze({ passed, durationMs, primesCount: primes.length, maxFlowResult });
}
