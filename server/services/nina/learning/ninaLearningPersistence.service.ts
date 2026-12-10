/**
 * ninaLearningPersistence.service.ts
 * White Caves Real Estate LLC — AI Nina Learning Loop Persistence (AEG-042)
 *
 * Persists PlaybookTemplates, recalibrated knowledge weights, and PII-scrubbed
 * training conversation logs to MongoDB via Prisma so Nina's learning compounds
 * across restarts and campaigns.
 */

import { PrismaClient } from '@prisma/client';
import type { PlaybookTemplate } from './winLossPlaybookExtractor.fp.js';
import type { WeightRecalibrationResult } from './selfEvaluatingGraph.fp.js';
import { scrubPiiForTraining } from '../privacy/piiScrubber.fp.js';

const prisma = new PrismaClient();

export async function persistPlaybookTemplate(playbook: PlaybookTemplate): Promise<void> {
  const isWin = playbook.outcome === 'WON';
  await prisma.ninaPlaybookTemplate.upsert({
    where: { dealId: playbook.dealId },
    create: {
      dealId: playbook.dealId,
      outcome: playbook.outcome,
      clusterName: playbook.clusterName,
      dealType: playbook.dealType,
      pricingAnchors: playbook.pricingAnchors,
      objectionPivots: playbook.objectionPivots,
      closingCtas: playbook.closingCtas,
      winCount: isWin ? 1 : 0,
      lossCount: isWin ? 0 : 1,
    },
    update: {
      outcome: playbook.outcome,
      clusterName: playbook.clusterName,
      dealType: playbook.dealType,
      pricingAnchors: playbook.pricingAnchors,
      objectionPivots: playbook.objectionPivots,
      closingCtas: playbook.closingCtas,
      winCount: isWin ? { increment: 1 } : undefined,
      lossCount: isWin ? undefined : { increment: 1 },
    },
  });
}

export async function loadPlaybooksForCluster(
  clusterName: string,
  dealType?: 'SALE' | 'LEASE'
) {
  return prisma.ninaPlaybookTemplate.findMany({
    where: {
      clusterName,
      ...(dealType ? { dealType } : {}),
    },
    orderBy: [{ winCount: 'desc' }, { updatedAt: 'desc' }],
    take: 25,
  });
}

export async function persistKnowledgeWeights(
  scope: string,
  result: WeightRecalibrationResult
): Promise<void> {
  await prisma.ninaKnowledgeWeightSnapshot.upsert({
    where: { scope },
    create: {
      scope,
      weights: result.updatedWeights,
      meanAbsoluteError: result.meanAbsoluteError,
      evaluatedCount: result.evaluatedCount,
    },
    update: {
      weights: result.updatedWeights,
      meanAbsoluteError: result.meanAbsoluteError,
      evaluatedCount: { increment: result.evaluatedCount },
    },
  });
}

export async function loadKnowledgeWeights(
  scope = 'default'
): Promise<Record<string, number> | null> {
  const snapshot = await prisma.ninaKnowledgeWeightSnapshot.findUnique({
    where: { scope },
  });
  if (!snapshot || typeof snapshot.weights !== 'object' || snapshot.weights === null) {
    return null;
  }
  return snapshot.weights as Record<string, number>;
}

export async function persistScrubbedTrainingLog(
  rawText: string,
  opts?: { sourceRef?: string; clusterName?: string }
) {
  const scrubbed = scrubPiiForTraining(rawText);
  return prisma.ninaScrubbedTrainingLog.create({
    data: {
      sourceRef: opts?.sourceRef ?? null,
      clusterName: opts?.clusterName ?? null,
      scrubbedText: scrubbed.scrubbedText,
      redactionCount: scrubbed.redactionCount,
      redactedCategories: scrubbed.redactedCategories,
    },
  });
}
