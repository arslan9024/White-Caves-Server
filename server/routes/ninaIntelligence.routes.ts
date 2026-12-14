// server/routes/ninaIntelligence.routes.ts (< 120 lines | AEG-042)
import type { NinaIntelligenceService } from '../services/whatsapp/ninaIntelligence.service';
import type { CrossSimThreadSummary, OutreachStage } from '../services/whatsapp/ninaOutreachSteps.fp';
import type { LeadHeatTier } from '../services/whatsapp/campaignDispatch.fp';

export function handleGetNinaContactAnalysis(
  service: NinaIntelligenceService,
  params: {
    phone: string;
    threads: readonly CrossSimThreadSummary[];
    stage: OutreachStage;
    inboundCount: number;
    outboundCount: number;
    currentTier: LeadHeatTier;
    latestInboundText: string;
  }
) {
  const analysis = service.analyzeContact(
    params.phone,
    params.threads,
    params.stage,
    params.inboundCount,
    params.outboundCount,
    params.currentTier,
    params.latestInboundText
  );
  return {
    status: 200,
    body: { ok: true, ...analysis },
  };
}
