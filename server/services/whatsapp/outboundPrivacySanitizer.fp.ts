/**
 * outboundPrivacySanitizer.fp.ts — Pure FP outbound WhatsApp payload sanitizer (AEG-043-P).
 * Redacts/blocks accidental leaks of doorNumber, plotNumber, sdNumber, municipalityNo,
 * dewaPremiseNo, or third-party landlord phone numbers before client.sendMessage().
 * AEG-042 (<350 lines) | AEG-046 (OOP/FP separation)
 */

export interface OutboundSanitizeResult {
  safeText: string;
  redactedFields: string[];
  blocked: boolean;
}

const SENSITIVE_FIELD_PATTERNS: ReadonlyArray<{ field: string; pattern: RegExp }> = [
  { field: 'doorNumber', pattern: /\b(?:door\s*(?:no|number|#)|unit\s*door)\s*[:=#-]?\s*[A-Z0-9-]{1,12}\b/gi },
  { field: 'plotNumber', pattern: /\b(?:plot\s*(?:no|number|#))\s*[:=#-]?\s*[A-Z0-9-]{1,15}\b/gi },
  { field: 'sdNumber', pattern: /\b(?:sd\s*(?:no|number|#)|sdNumber)\s*[:=#-]?\s*[A-Z0-9-]{1,15}\b/gi },
  { field: 'municipalityNo', pattern: /\b(?:municipality\s*(?:no|number|#)|municipalityNo)\s*[:=#-]?\s*[A-Z0-9-]{1,15}\b/gi },
  { field: 'dewaPremiseNo', pattern: /\b(?:dewa\s*(?:premise|account)?\s*(?:no|number|#)?|dewaPremiseNo)\s*[:=#-]?\s*[0-9-]{5,15}\b/gi },
];

const THIRD_PARTY_LANDLORD_PHONE_RE =
  /\b(?:landlord|owner)\s*(?:phone|mobile|whatsapp|contact|tel)?\s*[:=#-]?\s*(?:\+?\d[\d\s-]{7,15}\d)\b/gi;

/**
 * Pure FP sanitizer for outbound WhatsApp messages.
 */
export function sanitizeOutboundWhatsAppText(rawText: string): OutboundSanitizeResult {
  let safeText = String(rawText ?? '');
  const redactedFields: string[] = [];

  for (const { field, pattern } of SENSITIVE_FIELD_PATTERNS) {
    if (pattern.test(safeText)) {
      redactedFields.push(field);
      safeText = safeText.replace(pattern, `[REDACTED:${field}]`);
    }
  }

  if (THIRD_PARTY_LANDLORD_PHONE_RE.test(safeText)) {
    redactedFields.push('landlordPhone');
    safeText = safeText.replace(THIRD_PARTY_LANDLORD_PHONE_RE, '[REDACTED:landlordPhone]');
  }

  return {
    safeText,
    redactedFields,
    blocked: redactedFields.length > 0,
  };
}
