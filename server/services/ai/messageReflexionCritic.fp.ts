/**
 * messageReflexionCritic.fp.ts — Pure FP module (AEG-046 & AEG-043-P)
 *
 * Critic-Actor Reflexion Guardrail.
 * Deterministic pre-send critic gate validating every AI-drafted WhatsApp/email
 * message before dispatch:
 *   1. Blocks any leaked doorNumber, plotNumber, sdNumber, municipalityNo,
 *      dewaPremiseNo, or owner phone/email (AEG-043-P).
 *   2. Blocks unauthorized commission discounts or binding rent promises
 *      (delegates to aiGuardrail.fp.ts).
 *   3. Enforces concise, high-conversion Dubai leasing copy (< 450 chars for
 *      initial WhatsApp outreach).
 */

import { applyAiGuardrail } from './aiGuardrail.fp';

export type MessageChannel = 'WHATSAPP_INITIAL' | 'WHATSAPP_FOLLOWUP' | 'EMAIL';

export type ReflexionCriticInput = {
  draftMessage: string;
  channel: MessageChannel;
  sensitiveValues?: {
    doorNumber?: string;
    plotNumber?: string;
    sdNumber?: string;
    municipalityNo?: string;
    dewaPremiseNo?: string;
    ownerPhone?: string;
    ownerEmail?: string;
  };
};

export type ReflexionCriticResult = {
  approved: boolean;
  sanitizedMessage: string;
  violations: string[];
  requiresHumanTakeover: boolean;
  characterCount: number;
};

const MAX_WHATSAPP_INITIAL_CHARS = 450;

const PRIVACY_LABEL_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  {
    label: 'Door/Unit number disclosure (AEG-043-P)',
    pattern: /\b(door\s*(no|number|#)?\s*[:\-]?\s*[a-z0-9\-]+)\b/gi,
  },
  {
    label: 'Plot number disclosure (AEG-043-P)',
    pattern: /\b(plot\s*(no|number|#)?\s*[:\-]?\s*[a-z0-9\-]+)\b/gi,
  },
  {
    label: 'SD number disclosure (AEG-043-P)',
    pattern: /\b(sd\s*(no|number|#)?\s*[:\-]?\s*[a-z0-9\-]+)\b/gi,
  },
  {
    label: 'Municipality number disclosure (AEG-043-P)',
    pattern: /\b(municipality\s*(no|number|#)?\s*[:\-]?\s*[a-z0-9\-]+)\b/gi,
  },
  {
    label: 'DEWA premise number disclosure (AEG-043-P)',
    pattern: /\b(dewa\s*(premise)?\s*(no|number|#)?\s*[:\-]?\s*\d{6,})\b/gi,
  },
  {
    label: 'Owner contact email disclosure (AEG-043-P)',
    pattern: /\b(owner|landlord)\s*(email|e-mail)\s*[:\-]?\s*[^\s@]+@[^\s@]+\.[^\s@]+/gi,
  },
  {
    label: 'Owner phone disclosure (AEG-043-P)',
    pattern: /\b(owner|landlord)\s*(phone|mobile|tel|whatsapp)\s*[:\-]?\s*\+?\d[\d\s\-]{6,}/gi,
  },
];

function redactLiteralValue(text: string, value: string | undefined, label: string, violations: string[]): string {
  if (!value || value.trim().length < 3) return text;
  const escaped = value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(escaped, 'gi');
  if (regex.test(text)) {
    violations.push(`Leaked ${label} (AEG-043-P)`);
    return text.replace(regex, '[REDACTED]');
  }
  return text;
}

/**
 * Deterministic Critic-Actor pre-send gate for AI-drafted outreach.
 */
export function evaluateMessageWithCritic(
  input: ReflexionCriticInput,
): ReflexionCriticResult {
  const violations: string[] = [];
  let sanitized = input.draftMessage.trim();

  // 1. Check explicit sensitive values if provided
  const sv = input.sensitiveValues;
  if (sv) {
    sanitized = redactLiteralValue(sanitized, sv.doorNumber, 'doorNumber', violations);
    sanitized = redactLiteralValue(sanitized, sv.plotNumber, 'plotNumber', violations);
    sanitized = redactLiteralValue(sanitized, sv.sdNumber, 'sdNumber', violations);
    sanitized = redactLiteralValue(sanitized, sv.municipalityNo, 'municipalityNo', violations);
    sanitized = redactLiteralValue(sanitized, sv.dewaPremiseNo, 'dewaPremiseNo', violations);
    sanitized = redactLiteralValue(sanitized, sv.ownerPhone, 'ownerPhone', violations);
    sanitized = redactLiteralValue(sanitized, sv.ownerEmail, 'ownerEmail', violations);
  }

  // 2. Check generic privacy patterns
  for (const rule of PRIVACY_LABEL_PATTERNS) {
    if (rule.pattern.test(sanitized)) {
      violations.push(rule.label);
      sanitized = sanitized.replace(rule.pattern, '[REDACTED]');
      rule.pattern.lastIndex = 0;
    }
  }

  // 3. Apply commercial & RERA guardrail (commission waivers, binding rent promises)
  const commercialCheck = applyAiGuardrail(sanitized);
  sanitized = commercialCheck.sanitizedMessage;
  if (commercialCheck.violations.length > 0) {
    violations.push(...commercialCheck.violations);
  }

  // 4. Enforce concise WhatsApp initial outreach (< 450 chars)
  if (
    input.channel === 'WHATSAPP_INITIAL' &&
    sanitized.length >= MAX_WHATSAPP_INITIAL_CHARS
  ) {
    violations.push(
      `Initial WhatsApp outreach exceeds ${MAX_WHATSAPP_INITIAL_CHARS} chars (${sanitized.length})`,
    );
  }

  return {
    approved: violations.length === 0,
    sanitizedMessage: sanitized,
    violations,
    requiresHumanTakeover:
      commercialCheck.triggerHumanTakeover ||
      violations.some((v: any) => v.includes('AEG-043-P')),
    characterCount: sanitized.length,
  };
}
