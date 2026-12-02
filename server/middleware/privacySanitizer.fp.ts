/**
 * privacySanitizer.fp.ts
 * AEG-043-P Public Privacy Law: Pure functional masking for sensitive UAE property
 * identifiers, landlord/owner contacts, and structured log redaction.
 */

export const AEG_043_P_MASKED_FIELDS = [
  'doorNumber',
  'plotNumber',
  'sdNumber',
  'municipalityNo',
  'dewaPremiseNo',
  'landlordPhone',
  'ownerPhone',
  'ownerContact',
  'landlordContact',
] as const;

const SENSITIVE_LOG_KEYS = new Set([
  ...AEG_043_P_MASKED_FIELDS,
  'password',
  'passwordHash',
  'token',
  'accessToken',
  'refreshToken',
  'otp',
  'secret',
  'authorization',
]);

export function maskPhoneContact(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const trimmed = String(phone).trim();
  if (trimmed.length <= 4) return '****';
  return `${'*'.repeat(trimmed.length - 4)}${trimmed.slice(-4)}`;
}

export function sanitizePublicPayload<T>(input: T): T {
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input.map(item => sanitizePublicPayload(item)) as unknown as T;
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if ((AEG_043_P_MASKED_FIELDS as readonly string[]).includes(key)) {
        out[key] = key.toLowerCase().includes('phone') || key.toLowerCase().includes('contact')
          ? maskPhoneContact(value as string | null | undefined)
          : '[REDACTED-AEG-043-P]';
      } else {
        out[key] = sanitizePublicPayload(value);
      }
    }
    return out as T;
  }
  return input;
}

export function redactSensitiveLogFields<T>(input: T): T {
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input.map(item => redactSensitiveLogFields(item)) as unknown as T;
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_LOG_KEYS.has(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactSensitiveLogFields(value);
      }
    }
    return out as T;
  }
  return input;
}
