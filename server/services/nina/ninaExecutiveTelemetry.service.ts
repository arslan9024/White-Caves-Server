import { PrismaClient } from '@prisma/client';
import { sessionRecoveryService } from '../whatsapp/recovery/sessionRecovery.service.js';

const prisma = new PrismaClient();

export interface PlaybookPerformanceSummary {
  id: string;
  dealId: string;
  clusterName: string;
  dealType: string;
  outcome: string;
  winCount: number;
  lossCount: number;
  winRate: number;
  pricingAnchors: string[];
  objectionPivots: string[];
  closingCtas: string[];
}

export interface WeightDriftSnapshot {
  scope: string;
  weights: unknown;
  meanAbsoluteError: number;
  evaluatedCount: number;
  updatedAt: string;
}

export interface NinaExecutiveTelemetry {
  generatedAt: string;
  coachingDirectives: Record<string, unknown>;
  playbooks: PlaybookPerformanceSummary[];
  weightSnapshots: WeightDriftSnapshot[];
  scrubbedTrainingCount: number;
}

export async function getNinaExecutiveTelemetry(): Promise<NinaExecutiveTelemetry> {
  const coachingDirectives = sessionRecoveryService.getCampaignRuleAdjustments();

  const [rawPlaybooks, rawSnapshots, scrubbedTrainingCount] = await Promise.all([
    prisma.ninaPlaybookTemplate.findMany({
      orderBy: [{ winCount: 'desc' }, { updatedAt: 'desc' }],
      take: 25,
    }),
    prisma.ninaKnowledgeWeightSnapshot.findMany({
      orderBy: { updatedAt: 'desc' },
      take: 10,
    }),
    prisma.ninaScrubbedTrainingLog.count(),
  ]);

  const playbooks: PlaybookPerformanceSummary[] = rawPlaybooks.map((p) => {
    const total = p.winCount + p.lossCount;
    const winRate = total > 0 ? Math.round((p.winCount / total) * 1000) / 10 : 0;
    return {
      id: p.id,
      dealId: p.dealId,
      clusterName: p.clusterName,
      dealType: p.dealType,
      outcome: p.outcome,
      winCount: p.winCount,
      lossCount: p.lossCount,
      winRate,
      pricingAnchors: p.pricingAnchors,
      objectionPivots: p.objectionPivots,
      closingCtas: p.closingCtas,
    };
  });

  const weightSnapshots: WeightDriftSnapshot[] = rawSnapshots.map((s) => ({
    scope: s.scope,
    weights: s.weights,
    meanAbsoluteError: s.meanAbsoluteError,
    evaluatedCount: s.evaluatedCount,
    updatedAt: s.updatedAt.toISOString(),
  }));

  return {
    generatedAt: new Date().toISOString(),
    coachingDirectives,
    playbooks,
    weightSnapshots,
    scrubbedTrainingCount,
  };
}
