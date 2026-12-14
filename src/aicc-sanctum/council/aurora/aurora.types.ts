// src/aicc-sanctum/council/aurora/aurora.types.ts (< 350 lines | AEG-042 & AEG-EULER)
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
