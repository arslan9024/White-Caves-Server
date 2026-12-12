/**
 * Pure FP UAE Mobile Phone Normalizer (AEG-046 / AEG-057)
 *
 * Salvages common UAE mobile formats:
 *  - 05XXXXXXXX -> 9715XXXXXXXX
 *  - 9715XXXXXXXX -> 9715XXXXXXXX
 *  - 009715XXXXXXXX -> 9715XXXXXXXX
 *  - +971 5X-XXX-XXXX / whitespace / dashes / parentheses
 * Returns null for unrecoverable numbers (landlines, short codes, international non-UAE).
 */

export interface UaePhoneNormalizationResult {
  normalizedDigits: string;
  jid: string;
  salvagedFrom: string;
}

const UAE_MOBILE_REGEX = /^9715[024568]\d{7}$/;

export function normalizeSalvageableUaePhone(raw: string): UaePhoneNormalizationResult | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('@lid') || trimmed.includes('@g.us')) return null;

  // Strip JID suffix if present, then strip all non-digit characters
  const withoutJid = trimmed.replace(/@s\.whatsapp\.net$/i, '').replace(/@c\.us$/i, '');
  let digits = withoutJid.replace(/\D/g, '');

  if (!digits) return null;

  // 009715XXXXXXXX -> 9715XXXXXXXX
  if (digits.startsWith('00971') && digits.length === 14) {
    digits = digits.slice(2);
  } else if (digits.startsWith('05') && digits.length === 10) {
    // 05XXXXXXXX -> 9715XXXXXXXX
    digits = `971${digits.slice(1)}`;
  } else if (digits.startsWith('5') && digits.length === 9) {
    // 5XXXXXXXX -> 9715XXXXXXXX
    digits = `971${digits}`;
  } else if (digits.startsWith('97105') && digits.length === 13) {
    // 97105XXXXXXXX -> 9715XXXXXXXX
    digits = `971${digits.slice(4)}`;
  }

  if (!UAE_MOBILE_REGEX.test(digits)) {
    return null;
  }

  return {
    normalizedDigits: digits,
    jid: `${digits}@s.whatsapp.net`,
    salvagedFrom: raw,
  };
}
