// src/aicc-sanctum/council/aurora/aurora.types.ts (< 350 lines | AEG-042 & AEG-EULER)
export type ComplexityClass = 'O(1)' | 'O(log N)' | 'O(sqrt(N))' | 'O(N)' | 'O(N log N)' | 'O(N^2)';

export interface EulerProof {
  readonly problemId: string;
  readonly smallCases: ReadonlyArray<{ readonly n: number; readonly exact: bigint }>;
  readonly recurrenceOrTheorem: string;
  readonly timeBound: ComplexityClass;
  readonly spaceBound: ComplexityClass;
}

export interface AuroraTask {
  readonly taskId: string;
  readonly domain: 'EULER_MATH' | 'ROUTE_TSP' | 'PDC_OPTIMIZATION' | 'GRAPH_MATCHING';
  readonly inputSize: number;
  readonly payload: unknown;
}

export type AuroraCommand =
  | { readonly type: 'SUBMIT_PROOF'; readonly proof: EulerProof }
  | { readonly type: 'EXECUTE_KERNEL'; readonly task: AuroraTask; readonly elapsedMs: number; readonly result: unknown }
  | { readonly type: 'REJECT_COMPLEXITY'; readonly taskId: string; readonly reason: string };

export interface AuroraSnapshot {
  readonly status: 'IDLE' | 'PROOF_VERIFIED' | 'SOLVED' | 'HALTED';
  readonly activeProof: EulerProof | null;
  readonly lastElapsedMs: number;
  readonly solvedCount: number;
}

export interface EulerBenchmarkMetrics {
  readonly passed: boolean;
  readonly durationMs: number;
  readonly primesCount: number;
  readonly maxFlowResult: number;
}

export interface ViewingRoutePoint {
  readonly id: string;
  readonly lat: number;
  readonly lng: number;
}

export interface AuroraReasoningStep {
  readonly phase: 'SMALL_CASES' | 'RECURRENCE_DETECTION' | 'ASYMPTOTIC_PROOF';
  readonly summary: string;
}
