/**
 * phoneCodec.fp.ts
 * Pure FP UAE & international phone-to-JID normalization (AEG-046).
 * Zero I/O imports.
 */

import { DEFAULT_COUNTRY_CODE, toE164Digits } from '../../../shared/phone/index.js';

export const UAE_COUNTRY_CODE = DEFAULT_COUNTRY_CODE;

/**
 * Normalizes a raw phone string into E.164 digits without leading '+'.
 * Delegates to canonical shared/phone/phoneNormalizer.fp.ts.
 */
export function normalizePhoneToE164Digits(rawPhone: string): string {
  return toE164Digits(rawPhone) ?? '';
}

/**
 * Checks whether normalized digits form a plausible E.164 phone number (8-15 digits).
 */
export function isValidWhatsAppDigits(digits: string): boolean {
  return /^\d{8,15}$/.test(digits);
}

/**
 * Formats a raw phone number into a WhatsApp JID (`<digits>@s.whatsapp.net`).
 */
export function formatPhoneToJid(rawPhone: string): string {
  const digits = normalizePhoneToE164Digits(rawPhone);
  return digits ? `${digits}@s.whatsapp.net` : '';
}
