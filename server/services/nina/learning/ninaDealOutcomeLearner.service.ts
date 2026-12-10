/**
 * ninaDealOutcomeLearner.service.ts
 * White Caves Real Estate LLC — AI Nina Closed-Loop Deal Learning (AEG-042)
 *
 * Connects CRM deal closures (WON / LOST) to Nina's persistent learning loop:
 *  1. Extracts & persists Win/Loss PlaybookTemplates
 *  2. Recalibrates & persists knowledge weights
 *  3. Scrubs PII & persists conversation training logs
 */

import { extractWinLossPlaybook, type ClosedDealTranscript, type PlaybookTemplate } from './winLossPlaybookExtractor.fp.js';
import { recalibrateKnowledgeWeights, type WeightRecalibrationResult } from './selfEvaluatingGraph.fp.js';
import {
  loadKnowledgeWeights,
  persistKnowledgeWeights,
  persistPlaybookTemplate,
  persistScrubbedTrainingLog,
} from './ninaLearningPersistence.service.js';

export interface ClosedDealLearningInput extends ClosedDealTranscript {
  predictedProbability: number;
  activeSignals: string[];
  scope?: string;
}

export interface ClosedDealLearningResult {
  playbook: PlaybookTemplate;
  recalibrated: WeightRecalibrationResult;
  scrubbedLogId: string;
}

export async function recordClosedDealLearning(
  input: ClosedDealLearningInput
): Promise<ClosedDealLearningResult> {
  const scope = input.scope ?? 'default';

  const playbook = extractWinLossPlaybook({
    dealId: input.dealId,
    outcome: input.outcome,
    clusterName: input.clusterName,
    dealType: input.dealType,
    outboundTurns: input.outboundTurns,
  });
  await persistPlaybookTemplate(playbook);

  const currentWeights = (await loadKnowledgeWeights(scope)) ?? {};
  const recalibrated = recalibrateKnowledgeWeights(currentWeights, [
    {
      dealId: input.dealId,
      predictedProbability: input.predictedProbability,
      actualOutcome: input.outcome,
      activeSignals: input.activeSignals,
    },
  ]);
  await persistKnowledgeWeights(scope, recalibrated);

  const scrubbedLog = await persistScrubbedTrainingLog(input.outboundTurns.join('\n'), {
    sourceRef: input.dealId,
    clusterName: input.clusterName,
  });

  return {
    playbook,
    recalibrated,
    scrubbedLogId: scrubbedLog.id,
  };
}
