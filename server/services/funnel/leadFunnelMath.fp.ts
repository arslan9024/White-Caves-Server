/**
 * leadFunnelMath.fp.ts
 * Pure FP lead priority scoring, SLA clawback checks, and funnel aggregation.
 * Standard: AEGIS V6.0 (AEG-042 < 350 lines, AEG-046 OOP/FP split).
 */

export type FunnelStageKey = 'ICE_COLD' | 'COLD' | 'WARM' | 'HOT' | 'DEAL_CLOSED';

export interface LeadPriorityInput {
  stage: FunnelStageKey;
  hasBlueTick: boolean;
  hasReplied: boolean;
  minutesSinceLastTouch: number;
  budgetAed: number | null;
}

export interface FunnelStageCounts {
  iceCold: number;
  cold: number;
  warm: number;
  hot: number;
  dealsClosed: number;
}

export const SLA_CLAWBACK_MINUTES = 120;

export function calculateLeadPriority(input: LeadPriorityInput): number {
  let score = 0;
  if (input.stage === 'HOT') score += 50;
  else if (input.stage === 'WARM') score += 35;
  else if (input.stage === 'COLD') score += 20;
  else if (input.stage === 'ICE_COLD') score += 5;

  if (input.hasReplied) score += 25;
  if (input.hasBlueTick) score += 15;
  if (input.budgetAed !== null && input.budgetAed > 0) score += 10;

  // Urgency boost for fresh replies (< 15 mins)
  if (input.hasReplied && input.minutesSinceLastTouch <= 15) {
    score += 15;
  }
  return Math.min(100, score);
}

export function isSlaClawbackDue(stage: FunnelStageKey, minutesUncontacted: number): boolean {
  return stage === 'WARM' && minutesUncontacted >= SLA_CLAWBACK_MINUTES;
}

export function aggregateFunnelMetrics(counts: FunnelStageCounts) {
  const pct = (num: number, den: number) =>
    den > 0 ? Math.round((num / den) * 1000) / 10 : 0;

  return {
    ...counts,
    contactToColdPct: pct(counts.cold, counts.iceCold),
    coldToWarmPct: pct(counts.warm, counts.cold),
    warmToHotPct: pct(counts.hot, counts.warm),
    hotToDealPct: pct(counts.dealsClosed, counts.hot),
    endToEndPct: pct(counts.dealsClosed, counts.iceCold),
  };
}
