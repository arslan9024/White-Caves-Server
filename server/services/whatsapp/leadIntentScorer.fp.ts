/**
 * leadIntentScorer.fp.ts — Pure FP (AEG-046)
 * Hot-Reply Intent Scorer for inbound WhatsApp seller replies.
 * Detects high-intent seller keywords (available, price, viewing, commission),
 * tags HOT_SELLER, and computes priority metadata for Socket.IO `feed:inbound`.
 * Zero I/O imports.
 */

export type LeadIntentTag = 'HOT_SELLER' | 'WARM_INQUIRY' | 'NEUTRAL';

export interface LeadIntentResult {
  readonly isHotSeller: boolean;
  readonly tag: LeadIntentTag;
  readonly score: number;
  readonly matchedKeywords: readonly string[];
  readonly priority: 'HIGH' | 'NORMAL';
}

const HOT_SELLER_KEYWORDS: ReadonlyArray<{ keyword: string; pattern: RegExp; weight: number }> = [
  { keyword: 'available', pattern: /\bavailable\b/i, weight: 30 },
  { keyword: 'price', pattern: /\b(price|asking|aed)\b/i, weight: 25 },
  { keyword: 'viewing', pattern: /\b(viewing|view|visit|appointment)\b/i, weight: 30 },
  { keyword: 'commission', pattern: /\b(commission|fee|agency)\b/i, weight: 25 },
];

/**
 * Scores an inbound seller message and tags `HOT_SELLER` when any
 * high-intent seller keyword is matched.
 */
export function scoreInboundLeadIntent(messageText: string): LeadIntentResult {
  const text = String(messageText || '').trim();
  if (!text) {
    return {
      isHotSeller: false,
      tag: 'NEUTRAL',
      score: 0,
      matchedKeywords: [],
      priority: 'NORMAL',
    };
  }

  const matchedKeywords: string[] = [];
  let score = 0;

  for (const entry of HOT_SELLER_KEYWORDS) {
    if (entry.pattern.test(text)) {
      matchedKeywords.push(entry.keyword);
      score += entry.weight;
    }
  }

  const cappedScore = Math.min(100, score);
  const isHotSeller = matchedKeywords.length > 0;

  return {
    isHotSeller,
    tag: isHotSeller ? 'HOT_SELLER' : 'NEUTRAL',
    score: cappedScore,
    matchedKeywords,
    priority: isHotSeller ? 'HIGH' : 'NORMAL',
  };
}
