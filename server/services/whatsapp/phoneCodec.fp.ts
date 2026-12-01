/**
 * phoneCodec.fp.ts
 * Pure FP UAE & international phone-to-JID normalization (AEG-046).
 * Zero I/O imports.
 */

export const UAE_COUNTRY_CODE = '971';

/**
 * Normalizes a raw phone string into E.164 digits without leading '+'.
 * Handles UAE local formats (05X... -> 9715X..., 00971... -> 971...).
 */
export function normalizePhoneToE164Digits(rawPhone: string): string {
  const trimmed = String(rawPhone || '').trim();
  if (!trimmed) return '';

  // Strip everything except digits
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';

  // Strip international 00 prefix
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  // UAE local mobile/landline: 05XXXXXXXX or 04XXXXXXX -> 9715XXXXXXXX
  if (digits.startsWith('0') && digits.length >= 9 && digits.length <= 10) {
    digits = `${UAE_COUNTRY_CODE}${digits.slice(1)}`;
  }

  // Bare 9-digit UAE mobile starting with 5: 5XXXXXXXX -> 9715XXXXXXXX
  if (digits.length === 9 && digits.startsWith('5')) {
    digits = `${UAE_COUNTRY_CODE}${digits}`;
  }

  return digits;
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
