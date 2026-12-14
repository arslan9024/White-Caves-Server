// src/aicc-sanctum/council/aurora/aurora.controller.oop.ts (< 350 lines | AEG-042)
import { AuroraCouncilAggregate } from './aurora.oop';
import { validateViewingPoints } from './aurora.schema';
import { optimizeViewingRoute } from './aurora.algo.fp';

export class AuroraCouncilController {
  constructor(private readonly aggregate = new AuroraCouncilAggregate()) {}

  public runHealthGate() {
    return this.aggregate.executeComplexityGate();
  }

  public optimizeRoute(rawPoints: unknown) {
    const points = validateViewingPoints(rawPoints);
    return optimizeViewingRoute(points);
  }
}
