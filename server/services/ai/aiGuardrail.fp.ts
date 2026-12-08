/**
 * aiGuardrail.fp.ts — Pure FP module (AEG-046)
 *
 * Deterministic AI Commitment Guardrail.
 * Post-processes Linda and Nina outbound WhatsApp messages to block:
 *   - Unauthorized commission waivers
 *   - Unapproved rent discounts
 *   - Unverified Trakheesi/DEWA claims
 *
 * Returns sanitized message + a flag for 30-min human takeover when needed.
 */

export type GuardrailResult = {
  sanitizedMessage: string;
  blocked: boolean;
  triggerHumanTakeover: boolean;
  violations: string[];
};

type ViolationRule = {
  id: string;
  pattern: RegExp;
  violation: string;
  triggersTakeover: boolean;
  replacement?: string;
};

const GUARDRAIL_RULES: ViolationRule[] = [
  {
    id: 'COMMISSION_WAIVER',
    pattern:
      /\b(no commission|commission free|waive commission|0% commission|zero commission|commission waived)\b/gi,
    violation: 'Unauthorized commission waiver statement',
    triggersTakeover: true,
    replacement: '[Commission terms to be confirmed by human agent]',
  },
  {
    id: 'UNAPPROVED_DISCOUNT',
    pattern:
      /\b(I can give|I can offer|we can offer|we can reduce|reduce the rent|drop the price|knock off|slash the price|special price just for you)\b/gi,
    violation: 'Unapproved discount offer',
    triggersTakeover: true,
    replacement: '[Pricing subject to management approval]',
  },
  {
    id: 'UNVERIFIED_TRAKHEESI',
    pattern: /\b(trakheesi approved|trakheesi valid|permit is active|permit confirmed)\b/gi,
    violation: 'Unverified Trakheesi permit claim',
    triggersTakeover: false,
    replacement: '[Trakheesi status to be verified — contact office]',
  },
  {
    id: 'UNVERIFIED_DEWA',
    pattern: /\b(dewa connected|dewa active|electricity is on|water is connected)\b/gi,
    violation: 'Unverified DEWA connectivity claim',
    triggersTakeover: false,
    replacement: '[DEWA status to be confirmed by landlord]',
  },
  {
    id: 'PRICE_GUARANTEE',
    pattern: /\b(guaranteed price|price guaranteed|locked price|best price guaranteed|lowest price)\b/gi,
    violation: 'Unauthorized price guarantee',
    triggersTakeover: true,
    replacement: '[Pricing subject to market conditions and approval]',
  },
  {
    id: 'OFFPLAN_PROMISE',
    pattern: /\b(guaranteed roi|roi guaranteed|guaranteed rental yield|guaranteed yield|guaranteed appreciation|guaranteed handover|handover guaranteed)\b/gi,
    violation: 'Unauthorized off-plan ROI or handover promise',
    triggersTakeover: true,
    replacement: '[Projected returns and handover timelines are indicative and subject to developer terms]',
  },
];

/**
 * Run AI message through the guardrail ruleset.
 * Returns the sanitized message and takeover flag.
 */
export function applyAiGuardrail(rawMessage: string): GuardrailResult {
  let sanitized = rawMessage;
  const violations: string[] = [];
  let triggerHumanTakeover = false;

  for (const rule of GUARDRAIL_RULES) {
    if (rule.pattern.test(sanitized)) {
      violations.push(rule.violation);
      if (rule.triggersTakeover) triggerHumanTakeover = true;
      if (rule.replacement) {
        sanitized = sanitized.replace(rule.pattern, rule.replacement);
      }
      // Reset lastIndex for global regex
      rule.pattern.lastIndex = 0;
    }
  }

  return {
    sanitizedMessage: sanitized,
    blocked: violations.length > 0,
    triggerHumanTakeover,
    violations,
  };
}

/**
 * Convenience check: does a message require immediate human takeover?
 */
export function requiresHumanTakeover(message: string): boolean {
  return applyAiGuardrail(message).triggerHumanTakeover;
}
