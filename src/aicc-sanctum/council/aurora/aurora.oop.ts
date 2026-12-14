// src/aicc-sanctum/council/aurora/aurora.oop.ts (< 350 lines | AEG-042)
import type { AuroraReasoningStep, EulerBenchmarkMetrics } from './aurora.types';
import { runAuroraEulerGate } from './aurora.bench';

export class AuroraCouncilAggregate {
  private readonly steps: AuroraReasoningStep[] = [];
  private lastBenchmark: EulerBenchmarkMetrics | null = null;

  public recordReasoningStep(step: AuroraReasoningStep): void {
    this.steps.push(Object.freeze({ ...step }));
  }

  public executeComplexityGate(): EulerBenchmarkMetrics {
    this.lastBenchmark = runAuroraEulerGate();
    return this.lastBenchmark;
  }

  public get snapshot() {
    return Object.freeze({
      steps: Object.freeze([...this.steps]),
      lastBenchmark: this.lastBenchmark,
    });
  }
}
