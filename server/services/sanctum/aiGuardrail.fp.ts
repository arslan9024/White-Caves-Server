/**
 * Pure functional AI Guardrail (AEG-043-P / AEG-044).
 * Prevents unauthorized price/legal commitments and strips sensitive property/landlord PII.
 */

export interface GuardrailCheckResult {
  status: 'PASS' | 'BLOCKED';
  reason?: string;
}

const FORBIDDEN_COMMITMENT_PATTERNS = [
  /\bguarantee\s+(?:discount|waiver|refund|price)\b/i,
  /\bwaive\s+(?:commission|deposit|rera|ejari)\b/i,
  /\blegal\s+binding\s+offer\b/i,
];

const SENSITIVE_KEYS = new Set([
  'doorNumber',
  'plotNumber',
  'sdNumber',
  'municipalityNo',
  'dewaPremiseNo',
  'landlordPhone',
  'landlordEmail',
  'landlordContact',
]);

export function evaluateAiGuardrail(text: string): GuardrailCheckResult {
  for (const pattern of FORBIDDEN_COMMITMENT_PATTERNS) {
    if (pattern.test(text)) {
      return {
        status: 'BLOCKED',
        reason: `Blocked unauthorized commitment matching ${pattern.source}`,
      };
    }
  }
  return { status: 'PASS' };
}

export function sanitizeSanctumPayload<T extends Record<string, unknown>>(payload: T): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (SENSITIVE_KEYS.has(key)) {
      sanitized[key] = '[REDACTED]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      sanitized[key] = sanitizeSanctumPayload(value as Record<string, unknown>);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}
