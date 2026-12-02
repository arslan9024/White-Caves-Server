export type LeadUrgencyTier = 'HOT_NOW' | 'WARM_7D' | 'COLD_30D';

const HOT_KEYWORDS = /\b(today|now|urgent|asap|ready|cash|viewing|call me|interested)\b/i;
const WARM_KEYWORDS = /\b(next week|soon|price|details|send|brochure|maybe|available)\b/i;

export function scoreLeadUrgency(messageText: string): {
  tier: LeadUrgencyTier;
  score: number;
} {
  const text = (messageText || '').trim();
  if (!text) return { tier: 'COLD_30D', score: 10 };
  if (HOT_KEYWORDS.test(text)) return { tier: 'HOT_NOW', score: 90 };
  if (WARM_KEYWORDS.test(text)) return { tier: 'WARM_7D', score: 60 };
  return { tier: 'COLD_30D', score: 25 };
}
