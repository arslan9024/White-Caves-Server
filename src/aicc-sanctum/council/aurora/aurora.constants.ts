// src/aicc-sanctum/council/aurora/aurora.constants.ts (< 350 lines | AEG-042 & AEG-057)
import type { ComplexityClass } from './aurora.types';

export const AURORA_META = {
  AGENT_ID: 'AEG-COUNCIL-AURORA',
  ROLE: 'Principal Algorithmic & Mathematical Architect',
  MAX_EXECUTION_MS: 1_000, // 60x stricter than Project Euler's 1-minute rule
  MIN_SMALL_CASES: 4,
} as const;

export const COMPLEXITY_RANK: Readonly<Record<ComplexityClass, number>> = Object.freeze({
  'O(1)': 1,
  'O(log N)': 2,
  'O(sqrt(N))': 3,
  'O(N)': 4,
  'O(N log N)': 5,
  'O(N^2)': 6,
});

export const ERR_CODES = {
  NO_PROOF: 'AURORA_001_MISSING_PROOF',
  INSUFFICIENT_CASES: 'AURORA_002_FEWER_THAN_4_SMALL_CASES',
  BRUTE_FORCE_REJECTED: 'AURORA_003_ASYMPTOTIC_BOUND_TOO_HIGH',
  LATENCY_BREACH: 'AURORA_004_EXCEEDED_1000MS_GATE',
} as const;

export const AURORA_EULER_MAX_MS = 1000;
export const AURORA_DEPT_CODE = 'DEPT-04';
export const AURORA_REPORTING_TO = 'zoe';
export const AURORA_DEFAULT_MOD = 1_000_000_007n;
