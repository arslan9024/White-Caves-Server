// src/aicc-sanctum/council/aurora/aurora.bench.ts (< 350 lines | AEG-EULER)
import { modPow, sievePrimes, DinicMaxFlow } from './aurora.algo.fp';

export interface AuroraBenchmarkResult {
  readonly passed: boolean;
  readonly durationMs: number;
  readonly primesCount: number;
  readonly maxFlowResult: number;
}

export interface EulerBenchmarkCase {
  readonly id: number;
  readonly title: string;
  readonly expected: bigint;
  readonly solve: () => bigint;
}

function solvePe001(limit = 1000n): bigint {
  const sumDiv = (k: bigint) => {
    const m = (limit - 1n) / k;
    return (k * m * (m + 1n)) / 2n;
  };
  return sumDiv(3n) + sumDiv(5n) - sumDiv(15n);
}

function solvePe002(maxVal = 4_000_000n): bigint {
  let a = 2n;
  let b = 8n;
  let sum = a;
  while (b <= maxVal) {
    sum += b;
    const next = 4n * b + a;
    a = b;
    b = next;
  }
  return sum;
}

function solvePe010(limit = 2_000_000): bigint {
  return sievePrimes(limit - 1).reduce((acc, p) => acc + BigInt(p), 0n);
}

export const AURORA_EULER_SUITE: readonly EulerBenchmarkCase[] = Object.freeze([
  { id: 1, title: 'Multiples of 3 or 5', expected: 233168n, solve: () => solvePe001() },
  { id: 2, title: 'Even Fibonacci Numbers', expected: 4613732n, solve: () => solvePe002() },
  { id: 10, title: 'Summation of Primes', expected: 142913828922n, solve: () => solvePe010() },
]);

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
