/**
 * phoneNormalizer.fp.ts
 * Pure FP bidirectional converter: Local <-> E.164 <-> WhatsApp JID (@c.us / @s.whatsapp.net / @lid)
 * with auto-salvage (trunk zero, repeated 971, double-prefixed intl, concatenated dual numbers)
 * and AEG-043-P privacy masking.
 * Governance: AEG-042 (< 350 lines), AEG-046 (Pure FP, zero I/O).
 */

import {
  DEFAULT_COUNTRY_CODE,
  E164_MAX_DIGITS,
  E164_MIN_DIGITS,
  JID_DOMAINS,
  NON_UAE_DIAL_RULES,
  UAE_BARE_MOBILE_DIGITS,
  UAE_LOCAL_MOBILE_DIGITS,
  UAE_MOBILE_PREFIXES,
  UAE_MOBILE_TOTAL_DIGITS,
  UAE_TRUNK_ZERO_TOTAL_DIGITS,
} from './phoneCountryRules.constants.js';

export interface SalvageResult {
  readonly digits: string;
  readonly e164: string;
  readonly salvaged: boolean;
  readonly salvageReason?:
    | 'trunk_zero_stripped'
    | 'repeated_uae_prefix'
    | 'double_prefixed_intl'
    | 'concatenated_dual_number'
    | 'local_uae_expanded';
}

const UAE_MOBILE_PREFIX_SET = new Set<string>(UAE_MOBILE_PREFIXES);
const MULTI_PHONE_SPLIT_RE = /[/,;|]+/;

export function isLidJid(raw: string | null | undefined): boolean {
  return String(raw ?? '').trim().toLowerCase().endsWith(JID_DOMAINS.LID);
}

export function isGroupJid(raw: string | null | undefined): boolean {
  return String(raw ?? '').trim().toLowerCase().endsWith(JID_DOMAINS.GROUP);
}

export function stripJidDomain(raw: string | null | undefined): string {
  const trimmed = String(raw ?? '').trim();
  const atIdx = trimmed.indexOf('@');
  return atIdx === -1 ? trimmed : trimmed.slice(0, atIdx);
}

export function isValidUaeMobileDigits(digits: string): boolean {
  return (
    digits.length === UAE_MOBILE_TOTAL_DIGITS &&
    digits.startsWith(DEFAULT_COUNTRY_CODE) &&
    UAE_MOBILE_PREFIX_SET.has(digits.slice(3, 5))
  );
}

function collapseRepeatedUaePrefix(digits: string): { digits: string; collapsed: boolean } {
  let out = digits;
  let collapsed = false;
  while (out.startsWith('971971') && out.length >= 13) {
    out = out.slice(3);
    collapsed = true;
  }
  return { digits: out, collapsed };
}

function trySalvageDoublePrefixedIntl(digits: string): string | null {
  if (!digits.startsWith(DEFAULT_COUNTRY_CODE) || digits.length < 13) return null;
  const remainder = digits.slice(DEFAULT_COUNTRY_CODE.length);
  for (const rule of NON_UAE_DIAL_RULES) {
    if (remainder.startsWith(rule.dialCode)) {
      const nationalLen = remainder.length - rule.dialCode.length;
      if (nationalLen >= rule.minNationalDigits && nationalLen <= rule.maxNationalDigits) {
        return remainder;
      }
    }
  }
  return null;
}

function trySalvageConcatenatedNumber(digits: string): string | null {
  if (digits.length < 20) return null;
  const first12 = digits.slice(0, UAE_MOBILE_TOTAL_DIGITS);
  if (isValidUaeMobileDigits(first12)) return first12;
  const last12 = digits.slice(-UAE_MOBILE_TOTAL_DIGITS);
  if (isValidUaeMobileDigits(last12)) return last12;
  for (const rule of NON_UAE_DIAL_RULES) {
    if (digits.startsWith(rule.dialCode)) {
      const candidateLen = rule.dialCode.length + rule.maxNationalDigits;
      if (digits.length >= candidateLen + 8) {
        return digits.slice(0, candidateLen);
      }
    }
  }
  return null;
}

/**
 * Attempts to salvage and normalize a single raw phone string into E.164 digits.
 */
export function salvagePhoneDigits(
  raw: string | null | undefined,
  defaultCountryCode: string = DEFAULT_COUNTRY_CODE
): SalvageResult | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed || isLidJid(trimmed) || isGroupJid(trimmed)) return null;

  const base = stripJidDomain(trimmed);
  const firstToken = base.split(MULTI_PHONE_SPLIT_RE).map((t) => t.trim()).find(Boolean) ?? '';
  let digits = firstToken.replace(/\D/g, '');
  if (!digits) return null;

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  // 1. Concatenated dual numbers (e.g. 24-digit 97150XXXXXXX9715XXXXX381)
  const splitConcat = trySalvageConcatenatedNumber(digits);
  if (splitConcat) {
    return {
      digits: splitConcat,
      e164: `+${splitConcat}`,
      salvaged: true,
      salvageReason: 'concatenated_dual_number',
    };
  }

  // 2. Repeated 971971... prefix
  const { digits: unrepeated, collapsed } = collapseRepeatedUaePrefix(digits);
  digits = unrepeated;

  // 3. Double-prefixed international (e.g. 97196650... -> 96650...)
  const doubleIntl = trySalvageDoublePrefixedIntl(digits);
  if (doubleIntl) {
    return {
      digits: doubleIntl,
      e164: `+${doubleIntl}`,
      salvaged: true,
      salvageReason: 'double_prefixed_intl',
    };
  }

  // 4. UAE trunk zero after 971 (97105XXXXXXXX -> 9715XXXXXXXX)
  if (
    digits.startsWith(`${DEFAULT_COUNTRY_CODE}05`) &&
    digits.length === UAE_TRUNK_ZERO_TOTAL_DIGITS
  ) {
    const fixed = `${DEFAULT_COUNTRY_CODE}${digits.slice(4)}`;
    return { digits: fixed, e164: `+${fixed}`, salvaged: true, salvageReason: 'trunk_zero_stripped' };
  }

  // 5. Local UAE 05XXXXXXXX -> 9715XXXXXXXX
  if (digits.startsWith('05') && digits.length === UAE_LOCAL_MOBILE_DIGITS) {
    const expanded = `${DEFAULT_COUNTRY_CODE}${digits.slice(1)}`;
    return { digits: expanded, e164: `+${expanded}`, salvaged: true, salvageReason: 'local_uae_expanded' };
  }

  // 6. Bare UAE 5XXXXXXXX -> 9715XXXXXXXX
  if (digits.startsWith('5') && digits.length === UAE_BARE_MOBILE_DIGITS) {
    const expanded = `${DEFAULT_COUNTRY_CODE}${digits}`;
    return { digits: expanded, e164: `+${expanded}`, salvaged: true, salvageReason: 'local_uae_expanded' };
  }

  // 7. Local UAE landline 0[234679]XXXXXXX -> 971[234679]XXXXXXX
  if (digits.startsWith('0') && digits.length === 9 && defaultCountryCode === DEFAULT_COUNTRY_CODE) {
    const expanded = `${DEFAULT_COUNTRY_CODE}${digits.slice(1)}`;
    return { digits: expanded, e164: `+${expanded}`, salvaged: true, salvageReason: 'local_uae_expanded' };
  }

  if (digits.startsWith('0') || digits.length < E164_MIN_DIGITS || digits.length > E164_MAX_DIGITS) {
    return null;
  }

  return {
    digits,
    e164: `+${digits}`,
    salvaged: collapsed,
    salvageReason: collapsed ? 'repeated_uae_prefix' : undefined,
  };
}

export function toE164(
  raw: string | null | undefined,
  defaultCountryCode: string = DEFAULT_COUNTRY_CODE
): string | null {
  return salvagePhoneDigits(raw, defaultCountryCode)?.e164 ?? null;
}

export function toE164Digits(
  raw: string | null | undefined,
  defaultCountryCode: string = DEFAULT_COUNTRY_CODE
): string | null {
  return salvagePhoneDigits(raw, defaultCountryCode)?.digits ?? null;
}

export function toLocalDisplay(raw: string | null | undefined): string {
  const e164 = toE164(raw);
  if (!e164) return String(raw ?? '').trim();
  const digits = e164.slice(1);
  if (isValidUaeMobileDigits(digits)) {
    return `0${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  return e164;
}

export function toInternationalDisplay(raw: string | null | undefined): string {
  const e164 = toE164(raw);
  if (!e164) return String(raw ?? '').trim();
  const digits = e164.slice(1);
  if (isValidUaeMobileDigits(digits)) {
    return `+971 ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  return e164;
}

export function toWhatsAppJid(
  raw: string | null | undefined,
  domain: '@c.us' | '@s.whatsapp.net' = JID_DOMAINS.CUS
): string | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  if (isLidJid(trimmed)) return trimmed;
  const digits = toE164Digits(trimmed);
  return digits ? `${digits}${domain}` : null;
}

/**
 * AEG-043-P: Masks any phone number or WhatsApp JID for safe logging.
 */
export function maskPhoneForLog(raw: string | null | undefined): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '[EMPTY_TARGET]';
  const lower = trimmed.toLowerCase();
  if (lower.endsWith(JID_DOMAINS.LID)) {
    const id = trimmed.slice(0, -JID_DOMAINS.LID.length);
    return id.length > 6 ? `${id.slice(0, 3)}***${id.slice(-3)}@lid` : '***@lid';
  }
  if (lower.endsWith(JID_DOMAINS.GROUP)) {
    const id = trimmed.slice(0, -JID_DOMAINS.GROUP.length);
    return id.length > 6 ? `${id.slice(0, 3)}***${id.slice(-3)}@g.us` : '***@g.us';
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 6) {
    return `${digits.slice(0, 3)}***${digits.slice(-3)}`;
  }
  return '[MASKED_TARGET]';
}
