// src/aicc-sanctum/council/aurora/aurora.events.oop.ts (< 350 lines | AEG-042)
import type { EulerBenchmarkMetrics } from './aurora.types';

export type AuroraEventListener = (metrics: EulerBenchmarkMetrics) => void;

export class AuroraEventBus {
  private readonly listeners: AuroraEventListener[] = [];

  public subscribe(listener: AuroraEventListener): void {
    this.listeners.push(listener);
  }

  public emitBenchmark(metrics: EulerBenchmarkMetrics): void {
    for (const listener of this.listeners) {
      listener(metrics);
    }
  }
}
