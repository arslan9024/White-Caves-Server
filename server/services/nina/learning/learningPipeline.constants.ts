/**
 * learningPipeline.constants.ts
 * White Caves Real Estate LLC — AI Nina Structured Learning Constants (AEG-057)
 */

export type DropOffRootCause =
  | 'SESSION_DISCONNECTED'
  | 'REPETITIVE_TEMPLATE'
  | 'BAD_TIMING'
  | 'UNRESOLVED_OBJECTION'
  | 'OPT_OUT_TRIGGERED';

export const PLAYBOOK_PATTERNS = {
  PRICING_ANCHOR: /\b(aed\s*[\d,]+(?:\.\d+)?(?:k|m)?|[\d,]+(?:\.\d+)?\s*(?:k|m)\s*aed|per\s+sq\.?\s*ft|net\s+yield\s*\d+(?:\.\d+)?%)\b/i,
  OBJECTION_PIVOT: /\b(understand\s+your\s+concern|flexible\s+on\s+cheques|compare\s+with|market\s+benchmark|waive\s+the|service\s+charge\s+breakdown)\b/i,
  CLOSING_CTA: /\b(book\s+a\s+viewing|reserve\s+the\s+unit|send\s+passport|draft\s+form\s*f|prepare\s+ejari|lock\s+in)\b/i,
} as const;

export const LEARNING_BOUNDS = {
  MIN_WEIGHT: 0.2,
  MAX_WEIGHT: 2.5,
  LEARNING_RATE: 0.15,
} as const;
