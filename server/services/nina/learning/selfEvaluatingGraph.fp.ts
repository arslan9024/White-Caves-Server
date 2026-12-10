/**
 * selfEvaluatingGraph.fp.ts
 * White Caves Real Estate LLC — AI Nina Self-Evaluating Knowledge Graph (AEG-042)
 *
 * Compares Nina's predicted deal outcomes against actual CRM deal closures,
 * continuously recalibrating scoring weights.
 */

import { LEARNING_BOUNDS } from './learningPipeline.constants.js';

export interface PredictionOutcomePair {
  dealId: string;
  predictedProbability: number; // 0..100
  actualOutcome: 'WON' | 'LOST';
  activeSignals: string[];
}

export interface WeightRecalibrationResult {
  updatedWeights: Record<string, number>;
  meanAbsoluteError: number;
  evaluatedCount: number;
}

function clampWeight(w: number): number {
  return Math.max(LEARNING_BOUNDS.MIN_WEIGHT, Math.min(LEARNING_BOUNDS.MAX_WEIGHT, Number(w.toFixed(4))));
}

/**
 * Pure FP recalibrator: updates signal weights based on prediction error
 * against actual CRM closures.
 */
export function recalibrateKnowledgeWeights(
  currentWeights: Record<string, number>,
  observations: PredictionOutcomePair[]
): WeightRecalibrationResult {
  if (observations.length === 0) {
    return {
      updatedWeights: { ...currentWeights },
      meanAbsoluteError: 0,
      evaluatedCount: 0,
    };
  }

  const nextWeights: Record<string, number> = { ...currentWeights };
  let totalAbsError = 0;

  for (const obs of observations) {
    const actual = obs.actualOutcome === 'WON' ? 1 : 0;
    const predicted = Math.max(0, Math.min(100, obs.predictedProbability)) / 100;
    const error = actual - predicted; // positive => under-predicted, negative => over-predicted
    totalAbsError += Math.abs(error);

    for (const signal of obs.activeSignals) {
      const prev = nextWeights[signal] ?? 1.0;
      nextWeights[signal] = clampWeight(prev + LEARNING_BOUNDS.LEARNING_RATE * error);
    }
  }

  return {
    updatedWeights: nextWeights,
    meanAbsoluteError: Number((totalAbsError / observations.length).toFixed(4)),
    evaluatedCount: observations.length,
  };
}
