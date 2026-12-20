// server/services/whatsapp/campaignDispatch.fp.ts (< 350 lines | AEG-042, AEG-043-P & AEG-046)
export type LeadHeatTier = 'ICE_COLD' | 'COLD' | 'WARM' | 'HOT';

export function isWithinDubaiQuietHours(nowUtc: Date = new Date(Date.now())): boolean {
  const dubaiHour = (nowUtc.getUTCHours() + 4) % 24;
  return dubaiHour >= 21 || dubaiHour < 9;
}

export function sanitizeOutboundCampaignCopy(rawText: string): string {
  return rawText
    .replace(/\b(?:Unit|Apt|Villa|Plot|DEWA|Flat)\s*(?:No\.?|#)?\s*[A-Z0-9-]{2,}\b/gi, '[REDACTED]')
    .replace(/\bWhite\s*Caves(?:\s*Real\s*Estate(?:\s*LLC)?)?\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function computeDispatchDelayMs(
  baseDelayMs: number,
  isProbation: boolean,
  jitterSeed: number = (Date.now() % 1000) / 1000
): number {
  const clampedSeed = Math.max(0, Math.min(1, jitterSeed));
  const multiplier = isProbation ? 2 : 1;
  const jitterMs = Math.round(clampedSeed * 3_000);
  return baseDelayMs * multiplier + jitterMs;
}

export function evaluateLeadHeatTransition(
  currentTier: LeadHeatTier,
  inboundText: string,
  hasViewingIntent: boolean
): LeadHeatTier {
  const lower = inboundText.toLowerCase();
  if (
    hasViewingIntent ||
    lower.includes('viewing') ||
    lower.includes('visit') ||
    lower.includes('offer') ||
    lower.includes('book')
  ) {
    return 'HOT';
  }
  if (
    lower.includes('budget') ||
    lower.includes('aed') ||
    lower.includes('month') ||
    lower.includes('cheque') ||
    lower.includes('timeline') ||
    lower.includes('ready')
  ) {
    return currentTier === 'HOT' ? 'HOT' : 'WARM';
  }
  if (currentTier === 'ICE_COLD' && inboundText.trim().length > 0) {
    return 'COLD';
  }
  return currentTier;
}
