/**
 * Linda Opportunity Intelligence — Opportunity Scoring Engine
 *
 * Ported from `arslan9024/whatsapp-bot-linda` → `OpportunityIntelligence.js`
 * Adapted to TypeScript and integrated with the White Caves lead scoring system.
 *
 * This module scores WhatsApp messages and lead profiles to determine
 * opportunity quality, urgency, and project interest using multi-dimensional
 * heuristics derived from Dubai/DAMAC Hills 2 real estate context.
 *
 * The scores produced here augment — not replace — the existing Prisma-backed
 * `calculateLeadScore()` in `server/services/ai/leadScoringService.ts`.
 */

// ─── Types ─────────────────────────────────────────────────────────────────

export interface MessageContext {
  message: string;
  phoneNumber?: string;
  previousMessages?: string[];
  leadStage?: string;
  source?: string;
}

export interface LeadProfile {
  name?: string;
  phone?: string;
  budgetMin?: number;
  budgetMax?: number;
  preferredAreas?: string[];
  timeline?: string; // "ASAP", "1-3 months", "3-6 months", "6+ months"
  dealType?: 'buy' | 'rent' | 'invest';
  lastContactDays?: number;
  engagementCount?: number;
  source?: string;
}

export interface OpportunityScore {
  total: number; // 0–100
  tier: 'high' | 'medium' | 'low' | 'cold';
  components: {
    urgency: number; // 0–25
    budget: number; // 0–25
    engagement: number; // 0–20
    projectInterest: number; // 0–20
    readiness: number; // 0–10
  };
  signals: string[]; // Human-readable signals detected
  recommendedAction: string;
  confidenceScore: number; // 0–1
}

// ─── Signal Dictionaries ────────────────────────────────────────────────────

const URGENCY_SIGNALS_HIGH = [
  'asap',
  'urgent',
  'immediately',
  'this week',
  'today',
  'now',
  'right away',
  'straight away',
  'need now',
  'as soon as possible',
  'need quickly',
  'move in ready',
];

const URGENCY_SIGNALS_MEDIUM = [
  'next month',
  'soon',
  'couple of months',
  'few weeks',
  'couple months',
  '1-2 months',
  '1 month',
  '2 months',
];

const BUDGET_SIGNALS_STRONG = [
  'cash buyer',
  'full payment',
  'ready to buy',
  'pre-approved',
  'pre approved',
  'approved mortgage',
  'cash purchase',
  'immediate transfer',
  'ready funds',
  'have budget',
  'budget ready',
];

const PROJECT_INTEREST_SIGNALS: Record<string, string[]> = {
  damac_hills_2: [
    'damac hills 2',
    'damac hills two',
    'dh2',
    'd-hills',
    'akoya',
    'akoya oxygen',
    'damac lagoons',
    'ibis',
    'radisson',
    'trump estates',
  ],
  downtown: ['downtown dubai', 'burj khalifa', 'blvd', 'opera district', 'old town'],
  marina: ['dubai marina', 'marina', 'jbr', 'jumeirah beach residence', 'marina walk'],
  jvc: ['jvc', 'jumeirah village circle', 'village circle'],
  palm: ['palm jumeirah', 'palm', 'the palm', 'palm island', 'nakheel'],
  business_bay: ['business bay', 'canal', 'executive towers', 'bay square'],
};

const DEAL_TYPE_SIGNALS: Record<string, string[]> = {
  buy: ['buy', 'purchase', 'buying', 'invest', 'investment', 'mortgage', 'own', 'ownership'],
  rent: ['rent', 'lease', 'rental', 'renting', 'leasing', 'tenant', 'monthly'],
  invest: ['roi', 'yield', 'rental yield', 'gross yield', 'return on investment', 'capital appreciation'],
};

export const NEGATIVE_SIGNALS = [
  'just browsing',
  'not interested',
  'too expensive',
  'wrong number',
  'spam',
  'unsubscribe',
  'stop',
  'dont contact',
  "don't contact",
];

// ─── Core scoring functions ─────────────────────────────────────────────────

/**
 * Calculate urgency score (0–25) from message text.
 */
export function scoreUrgency(message: string, timeline?: string): number {
  const lowerMsg = message.toLowerCase();
  const lowerTimeline = (timeline ?? '').toLowerCase();
  const combined = `${lowerMsg} ${lowerTimeline}`;

  if (URGENCY_SIGNALS_HIGH.some((s: any) => combined.includes(s))) return 25;
  if (URGENCY_SIGNALS_MEDIUM.some((s: any) => combined.includes(s))) return 15;
  if (combined.includes('3 months') || combined.includes('quarter')) return 10;
  if (combined.includes('6 months') || combined.includes('half year')) return 5;
  return 3; // Baseline — any enquiry shows some urgency
}

/**
 * Calculate budget readiness score (0–25).
 */
export function scoreBudget(
  message: string,
  budgetMin?: number,
  budgetMax?: number
): number {
  const lowerMsg = message.toLowerCase();
  let score = 0;

  if (BUDGET_SIGNALS_STRONG.some((s: any) => lowerMsg.includes(s))) {
    score += 20;
  }

  // Budget amount heuristics (AED)
  if (budgetMax !== undefined && budgetMin !== undefined) {
    const avgBudget = (budgetMin + budgetMax) / 2;
    if (avgBudget >= 3_000_000) score += 5; // AED 3M+ — serious buyer
    else if (avgBudget >= 1_000_000) score += 3;
    else if (avgBudget >= 500_000) score += 2;
    else score += 1;
  } else if (budgetMax !== undefined) {
    if (budgetMax >= 2_000_000) score += 4;
    else if (budgetMax >= 800_000) score += 2;
    else score += 1;
  }

  // Detect AED amount mentions in the message (suffixes k/m/mn are detected but
  // not converted to numeric values here; this is intent detection only — full
  // budget parsing is handled downstream by the CRM field extractor).
  const aedMatches = lowerMsg.match(/aed\s*([\d,]+(?:\.\d+)?(?:k|m|mn)?)/gi) ?? [];
  if (aedMatches.length > 0) score = Math.min(score + 3, 25);

  return Math.min(score, 25);
}

/**
 * Calculate engagement score (0–20) from conversation history.
 */
export function scoreEngagement(
  message: string,
  previousMessages?: string[],
  engagementCount?: number
): number {
  let score = 0;
  const messageLength = message.trim().length;

  // Message quality
  if (messageLength > 200) score += 8;
  else if (messageLength > 100) score += 5;
  else if (messageLength > 50) score += 3;
  else score += 1;

  // Questions indicate higher engagement
  const questionCount = (message.match(/\?/g) ?? []).length;
  score += Math.min(questionCount * 2, 6);

  // Previous interaction history
  const historyCount = previousMessages?.length ?? engagementCount ?? 0;
  if (historyCount >= 10) score += 6;
  else if (historyCount >= 5) score += 4;
  else if (historyCount >= 2) score += 2;
  else if (historyCount >= 1) score += 1;

  return Math.min(score, 20);
}

/**
 * Calculate project interest score (0–20).
 */
export function scoreProjectInterest(message: string, preferredAreas?: string[]): number {
  const lowerMsg = message.toLowerCase();
  let score = 0;

  for (const [, signals] of Object.entries(PROJECT_INTEREST_SIGNALS)) {
    if (signals.some((s: any) => lowerMsg.includes(s))) {
      score += 10;
      break; // First matching project cluster
    }
  }

  // Preferred areas from profile
  if (preferredAreas && preferredAreas.length > 0) {
    const areaBonus = preferredAreas.some((area: any) =>
      Object.values(PROJECT_INTEREST_SIGNALS).flat().some((s: any) => area.toLowerCase().includes(s))
    );
    if (areaBonus) score += 5;
  }

  // Specific property type interest
  const typeKeywords = ['villa', 'apartment', 'penthouse', 'townhouse', '1br', '2br', '3br', '4br', 'studio', 'duplex'];
  if (typeKeywords.some((k: any) => lowerMsg.includes(k))) score += 5;

  return Math.min(score, 20);
}

/**
 * Calculate deal-readiness score (0–10).
 */
export function scoreReadiness(message: string, leadStage?: string, dealType?: LeadProfile['dealType']): number {
  const lowerMsg = message.toLowerCase();
  let score = 0;

  // Lead stage from CRM (1=Acquisition → 10=PnL)
  if (leadStage !== undefined) {
    const stage = parseInt(String(leadStage), 10);
    if (!isNaN(stage)) {
      if (stage >= 6) score += 6; // Deposit / Contract / Handover stage
      else if (stage >= 4) score += 4; // Offer stage
      else if (stage >= 2) score += 2; // Matching/Viewing
    }
  }

  // Deal type specificity in message
  for (const [, signals] of Object.entries(DEAL_TYPE_SIGNALS)) {
    if (signals.some((s: any) => lowerMsg.includes(s))) {
      score += 3;
      break;
    }
  }

  if (dealType) score += 1; // Has a defined deal type

  return Math.min(score, 10);
}

/**
 * Check for negative signals — if found, return a very low score.
 */
export function hasNegativeSignals(message: string): boolean {
  const lowerMsg = message.toLowerCase();
  return NEGATIVE_SIGNALS.some((s: any) => lowerMsg.includes(s));
}

/**
 * Map total score to a tier.
 */
export function scoreTier(total: number): OpportunityScore['tier'] {
  if (total >= 70) return 'high';
  if (total >= 45) return 'medium';
  if (total >= 20) return 'low';
  return 'cold';
}

/**
 * Generate a recommended action based on the score.
 */
export function recommendAction(tier: OpportunityScore['tier'], signals: string[]): string {
  switch (tier) {
    case 'high':
      return 'Assign to senior agent immediately — hot lead with high conversion probability';
    case 'medium':
      return signals.includes('Budget signals detected')
        ? 'Follow up within 4 hours — warm lead with budget readiness signals'
        : 'Follow up within 24 hours — warm lead';
    case 'low':
      return 'Add to 7-day nurture sequence — low engagement but has interest signals';
    default:
      return 'Add to 30-day cold nurture sequence';
  }
}

export { scoreOpportunity, scoreOpportunityBatch, classifyMessage } from './opportunityScoringPublic.js';
