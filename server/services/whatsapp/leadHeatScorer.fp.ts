/**
 * Pure FP Lead Heat-Tier Auto-Scorer (Point 10).
 * Classifies threads into ICE_COLD, COLD, WARM, or HOT based on
 * reply recency, viewing intent, budget match, and move-in timeline.
 */

export type LeadHeatTier = 'ICE_COLD' | 'COLD' | 'WARM' | 'HOT';

export interface LeadHeatSignals {
  hoursSinceLastReply: number | null;
  hasViewingIntent: boolean;
  budgetMatched: boolean;
  moveInDays: number | null;
}

export interface LeadHeatScoreResult {
  score: number;
  tier: LeadHeatTier;
}

export function scoreLeadHeat(signals: LeadHeatSignals): LeadHeatScoreResult {
  let score = 0;

  if (signals.hoursSinceLastReply !== null && signals.hoursSinceLastReply >= 0) {
    if (signals.hoursSinceLastReply <= 24) score += 35;
    else if (signals.hoursSinceLastReply <= 72) score += 20;
    else if (signals.hoursSinceLastReply <= 168) score += 10;
  }

  if (signals.hasViewingIntent) score += 35;
  if (signals.budgetMatched) score += 15;

  if (signals.moveInDays !== null && signals.moveInDays >= 0) {
    if (signals.moveInDays <= 30) score += 20;
    else if (signals.moveInDays <= 90) score += 10;
  }

  const tier: LeadHeatTier =
    score >= 70 ? 'HOT' : score >= 40 ? 'WARM' : score >= 15 ? 'COLD' : 'ICE_COLD';

  return { score, tier };
}
