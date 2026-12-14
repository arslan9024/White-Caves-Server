// src/aicc-sanctum/council/aurora/aurora.repo.oop.ts (< 350 lines | AEG-042)
import type { EulerBenchmarkMetrics } from './aurora.types';

export class AuroraBenchmarkRepository {
  private readonly history: EulerBenchmarkMetrics[] = [];

  public save(metrics: EulerBenchmarkMetrics): void {
    this.history.push(Object.freeze({ ...metrics }));
  }

  public latest(): EulerBenchmarkMetrics | null {
    return this.history.length > 0 ? this.history[this.history.length - 1] : null;
  }
}
