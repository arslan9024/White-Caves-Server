// server/services/whatsapp/ninaHeatAnalyzer.fp.ts (< 350 lines | AEG-042 & AEG-046)
import type { LeadHeatTier } from './campaignDispatch.fp';

export interface NinaConversationInput {
  readonly currentTier: LeadHeatTier;
  readonly outboundCount: number;
  readonly inboundCount: number;
  readonly latestInboundText: string;
}

export interface NinaHeatEvaluation {
  readonly heatTier: LeadHeatTier;
  readonly promoted: boolean;
  readonly promotionReason: string;
  readonly detectedSignals: readonly string[];
  readonly recommendedNextAction: string;
}

const TIER_RANK: Record<LeadHeatTier, number> = {
  ICE_COLD: 0,
  COLD: 1,
  WARM: 2,
  HOT: 3,
};

const HOT_KEYWORDS = [
  'counter-offer', 'offer', 'cheque', 'commission', 'viewing', 'confirm viewing',
  'emirates id', 'eid', 'passport', 'title deed', 'form a', 'form b', 'form f', 'ejari',
] as const;

const WARM_KEYWORDS = [
  'bedroom', '3br', '4br', 'budget', 'aed', 'move-in', 'timeline',
  'available for rent', 'available for sale', 'cluster', 'damac hills 2',
] as const;

export function analyzeConversationAndPromoteHeat(
  input: NinaConversationInput
): NinaHeatEvaluation {
  if (input.outboundCount === 0 && input.inboundCount === 0) {
    return {
      heatTier: 'ICE_COLD',
      promoted: false,
      promotionReason: 'Never contacted across any fleet SIM.',
      detectedSignals: [],
      recommendedNextAction: 'Send Step 1 standalone greeting.',
    };
  }

  const lower = input.latestInboundText.toLowerCase();
  const hotSignals = HOT_KEYWORDS.filter((k) => lower.includes(k));
  const warmSignals = WARM_KEYWORDS.filter((k) => lower.includes(k));

  let candidate: LeadHeatTier = input.inboundCount > 0 ? 'COLD' : input.currentTier;
  let reason = 'Client replied with general acknowledgment.';
  let nextAction = 'Unlock Step 3 Rent/Sale inquiry.';

  if (hotSignals.length > 0) {
    candidate = 'HOT';
    reason = `Negotiation or transaction document signal detected (${hotSignals.join(', ')}).`;
    nextAction = 'Escalate on Primary Master (+971505760056) & request/verify KYC + DLD docs.';
  } else if (warmSignals.length > 0) {
    candidate = 'WARM';
    reason = `Actionable property/requirement details shared (${warmSignals.join(', ')}).`;
    nextAction = 'Shift immediately to Primary Master (+971505760056) & halt Hunter SIM outreach.';
  }

  // Monotonic promotion: never downgrade
  const finalTier = TIER_RANK[candidate] >= TIER_RANK[input.currentTier] ? candidate : input.currentTier;
  const promoted = TIER_RANK[finalTier] > TIER_RANK[input.currentTier];

  return {
    heatTier: finalTier,
    promoted,
    promotionReason: promoted ? reason : `Retained ${finalTier} (monotonic guard).`,
    detectedSignals: [...hotSignals, ...warmSignals],
    recommendedNextAction: nextAction,
  };
}
