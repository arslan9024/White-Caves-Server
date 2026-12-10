/**
 * Pure Functional Phone Normalizer & WhatsApp JID Canonicalizer
 * AEGIS V6.0: AEG-042 (<350 lines), AEG-043-P (log masking), AEG-046 (pure FP)
 */

export interface NormalizedPhoneResult {
  canonicalPhone: string;
  isValidMobile: boolean;
  isLandline: boolean;
  countryCode: string;
  masked: string;
}

const JID_SUFFIX_RE = /@(c\.us|s\.whatsapp\.net|lid|g\.us|broadcast)$/i;
const NON_DIGIT_PLUS_RE = /[^\d+]/g;
const UAE_LANDLINE_RE = /^\+971[234679]\d{7}$/;
const UAE_MOBILE_RE = /^\+9715[024568]\d{7}$/;
const ITU_E164_RE = /^\+[1-9]\d{6,14}$/;

/**
 * Strips WhatsApp JID suffixes (@c.us, @s.whatsapp.net, @lid) and normalizes to E.164.
 * Converts UAE local 05x... and 00971... formats into +9715x...
 */
export function canonicalizePhone(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  const strippedJid = raw.trim().replace(JID_SUFFIX_RE, '');
  let cleaned = strippedJid.replace(NON_DIGIT_PLUS_RE, '');
  if (!cleaned) return '';

  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  } else if (/^05\d{8}$/.test(cleaned)) {
    cleaned = `+971${cleaned.slice(1)}`;
  } else if (/^9715\d{8}$/.test(cleaned)) {
    cleaned = `+${cleaned}`;
  } else if (/^5\d{8}$/.test(cleaned)) {
    cleaned = `+971${cleaned}`;
  } else if (!cleaned.startsWith('+') && /^\d{7,15}$/.test(cleaned)) {
    cleaned = `+${cleaned}`;
  }

  return ITU_E164_RE.test(cleaned) ? cleaned : '';
}

/**
 * Masks a phone number per AEG-043-P: +971 50 *** 0636
 */
export function maskPhoneForLog(raw: string | null | undefined): string {
  const canonical = canonicalizePhone(raw);
  if (!canonical) return '[INVALID_PHONE]';
  if (canonical.length <= 7) return `${canonical.slice(0, 3)}***`;
  return `${canonical.slice(0, 6)}***${canonical.slice(-4)}`;
}

/**
 * Full phone inspection for quarantine & routing decisions.
 */
export function inspectPhone(raw: string | null | undefined): NormalizedPhoneResult {
  const canonicalPhone = canonicalizePhone(raw);
  if (!canonicalPhone) {
    return {
      canonicalPhone: '',
      isValidMobile: false,
      isLandline: false,
      countryCode: '',
      masked: '[INVALID_PHONE]',
    };
  }

  const isLandline = UAE_LANDLINE_RE.test(canonicalPhone);
  const isUaeMobile = UAE_MOBILE_RE.test(canonicalPhone);
  const isIntlMobile = !canonicalPhone.startsWith('+971') && ITU_E164_RE.test(canonicalPhone);

  return {
    canonicalPhone,
    isValidMobile: isUaeMobile || isIntlMobile,
    isLandline,
    countryCode: canonicalPhone.startsWith('+971') ? '971' : canonicalPhone.slice(1, 3),
    masked: maskPhoneForLog(canonicalPhone),
  };
}
