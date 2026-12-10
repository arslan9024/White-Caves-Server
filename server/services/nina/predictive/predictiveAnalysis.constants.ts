/**
 * predictiveAnalysis.constants.ts
 * White Caves Real Estate LLC — AI Nina Predictive Analysis Constants (AEG-057)
 *
 * Pure constants, weights, and pattern tables for pre-send simulation
 * and micro-intent scoring. Zero inline logic.
 */

export type LeadArchetype =
  | 'CASH_INVESTOR'
  | 'FOUR_CHEQUE_TENANT'
  | 'MORTGAGE_BUYER'
  | 'END_USER_LANDLORD'
  | 'CORPORATE_PORTFOLIO';

export type RecommendedTone =
  | 'CONVERSATIONAL_EN'
  | 'FORMAL_AR'
  | 'DATA_DRIVEN_INVESTOR'
  | 'REASSURING_TENANT';

export interface ArchetypeSensitivity {
  preferredTone: RecommendedTone;
  maxIdealWordCount: number;
  optimalSendHoursUtc: readonly [number, number];
  frictionTriggers: readonly RegExp[];
  highIntentTriggers: readonly RegExp[];
}

export const ARCHETYPE_SENSITIVITY_MAP: Record<LeadArchetype, ArchetypeSensitivity> = {
  CASH_INVESTOR: {
    preferredTone: 'DATA_DRIVEN_INVESTOR',
    maxIdealWordCount: 85,
    optimalSendHoursUtc: [6, 16], // 10:00-20:00 GST
    frictionTriggers: [/\b(long\s+term\s+payment|4\s+cheques|ejari\s+deposit)\b/i],
    highIntentTriggers: [/\b(roi|net\s+yield|service\s+charge|cap\s+rate|cash\s+offer|mou|form\s*f)\b/i],
  },
  FOUR_CHEQUE_TENANT: {
    preferredTone: 'REASSURING_TENANT',
    maxIdealWordCount: 70,
    optimalSendHoursUtc: [7, 17],
    frictionTriggers: [/\b(1\s+cheque\s+only|non[\s-]*negotiable|cash\s+upfront)\b/i],
    highIntentTriggers: [/\b(cheques?|ejari|dewa|move[\s-]*in|viewing|security\s+deposit)\b/i],
  },
  MORTGAGE_BUYER: {
    preferredTone: 'CONVERSATIONAL_EN',
    maxIdealWordCount: 95,
    optimalSendHoursUtc: [6, 15],
    frictionTriggers: [/\b(cash\s+buyers?\s+only|no\s+mortgage|48\s+hours\s+transfer)\b/i],
    highIntentTriggers: [/\b(pre[\s-]*approval|valuation|noc|bank|ltv|dld\s+fee)\b/i],
  },
  END_USER_LANDLORD: {
    preferredTone: 'CONVERSATIONAL_EN',
    maxIdealWordCount: 75,
    optimalSendHoursUtc: [7, 16],
    frictionTriggers: [/\b(lowball|urgent\s+distress|below\s+market)\b/i],
    highIntentTriggers: [/\b(form\s*a|listing|tenant\s+profile|rent\s+benchmark|renew)\b/i],
  },
  CORPORATE_PORTFOLIO: {
    preferredTone: 'DATA_DRIVEN_INVESTOR',
    maxIdealWordCount: 110,
    optimalSendHoursUtc: [5, 14],
    frictionTriggers: [/\b(casual|quick\s+chat|bro|mate)\b/i],
    highIntentTriggers: [/\b(bulk|portfolio|escrow|spv|corporate\s+lease|noc)\b/i],
  },
};

export const MICRO_INTENT_WEIGHTS = {
  LATENCY_IMPROVEMENT_BONUS: 20,
  LATENCY_DEGRADATION_PENALTY: -18,
  CHEQUE_HESITATION_SIGNAL: 15,
  SERVICE_CHARGE_QUERY_SIGNAL: 22,
  STATUTORY_TERM_SIGNAL: 18,
  MULTI_QUESTION_ENGAGEMENT: 12,
  ONE_WORD_REPLY_PENALTY: -15,
} as const;

export const MICRO_INTENT_PATTERNS = {
  CHEQUE_HESITATION: /\b(cheques?|pdc|post[\s-]*dated|installment|split\s+payment|how\s+many\s+payments)\b/i,
  SERVICE_CHARGE_QUERY: /\b(service\s+charge|maintenance\s+fee|chiller\s+free|district\s+cooling|hoa)\b/i,
  STATUTORY_READINESS: /\b(ejari|form\s*[abf]|noc|dld|title\s+deed|oqood|mou)\b/i,
  ONE_WORD_DISMISSAL: /^(ok|okay|k|noted|thanks|thx|maybe|later)\.?$/i,
} as const;

export const MICRO_INTENT_THRESHOLDS = {
  HOT_READY: 65,
  WARM_EVALUATING: 35,
  HESITANT_AT_RISK: 10,
} as const;
