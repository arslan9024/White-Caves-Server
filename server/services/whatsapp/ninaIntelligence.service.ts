// server/services/whatsapp/ninaIntelligence.service.ts (< 350 lines | AEG-042, AEG-043-P & AEG-046)
import { maskPhoneForLogs } from './pairingHelpers.fp';
import {
  classifyFleetContactHistory,
  normalizeFleetJid,
  resolveNextOutreachStep,
  type CrossSimThreadSummary,
  type OutreachStage,
} from './ninaOutreachSteps.fp';
import { analyzeConversationAndPromoteHeat } from './ninaHeatAnalyzer.fp';
import type { LeadHeatTier } from './campaignDispatch.fp';

export interface NinaContactAnalysis {
  readonly maskedPhone: string;
  readonly canonicalJid: string;
  readonly relationship: 'NEVER_CONTACTED' | 'PREVIOUSLY_CONTACTED';
  readonly priorSimCount: number;
  readonly outreachStep: string;
  readonly blocked: boolean;
  readonly messagePreview: string | null;
  readonly heatTier: LeadHeatTier;
  readonly promotionReason: string;
}

export class NinaIntelligenceService {
  public analyzeContact(
    rawPhone: string,
    threads: readonly CrossSimThreadSummary[],
    stage: OutreachStage,
    inboundCount: number,
    outboundCount: number,
    currentTier: LeadHeatTier,
    latestInboundText: string,
    clusterName = 'DAMAC Hills 2',
    intent: 'RENT' | 'SALE' = 'RENT'
  ): NinaContactAnalysis {
    const canonicalJid = normalizeFleetJid(rawPhone);
    const history = classifyFleetContactHistory(threads);
    const stepDecision = resolveNextOutreachStep({
      stage,
      inboundReplyCount: inboundCount,
      relationship: history.relationship,
      clusterName,
      intent,
    });
    const heat = analyzeConversationAndPromoteHeat({
      currentTier,
      outboundCount,
      inboundCount,
      latestInboundText,
    });

    return {
      maskedPhone: maskPhoneForLogs(rawPhone),
      canonicalJid,
      relationship: history.relationship,
      priorSimCount: history.priorSimCount,
      outreachStep: stepDecision.step,
      blocked: stepDecision.blocked,
      messagePreview: stepDecision.messageText,
      heatTier: heat.heatTier,
      promotionReason: heat.promotionReason,
    };
  }
}
