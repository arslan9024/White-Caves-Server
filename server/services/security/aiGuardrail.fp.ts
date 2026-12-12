/**
 * Pure FP AI Commitment Guardrail (Point 86).
 * Prevents AI agents (Zoe, Yamina, Dina, Linda) from promising unauthorized
 * discounts, waiving commissions, or fabricating RERA/DLD terms.
 */

export interface AiGuardrailResult {
  safe: boolean;
  violations: string[];
}

const PROHIBITED_COMMITMENT_PATTERNS: Array<{ code: string; pattern: RegExp }> = [
  { code: 'COMMISSION_WAIVER', pattern: /\b(waive|zero|0%|no)\s+(agency\s+)?commission\b/i },
  { code: 'UNAUTHORIZED_DISCOUNT', pattern: /\b(guaranteed|promise|approve)\s+\d+%\s+discount\b/i },
  { code: 'DLD_FEE_WAIVER', pattern: /\b(waive|free)\s+dld\s+(4%|transfer\s+fee)\b/i },
];

export function checkAiCommitmentGuardrail(replyText: string): AiGuardrailResult {
  const violations = PROHIBITED_COMMITMENT_PATTERNS
    .filter(({ pattern }) => pattern.test(replyText))
    .map(({ code }) => code);

  return {
    safe: violations.length === 0,
    violations,
  };
}
