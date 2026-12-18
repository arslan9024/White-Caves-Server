/**
 * phoneValidator.fp.ts
 * Pure FP phone & WhatsApp target classifier.
 * Distinguishes UAE_MOBILE, INTL_MOBILE, UAE_LANDLINE, WHATSAPP_LID, GROUP_JID, and INVALID.
 * Governance: AEG-042 (< 350 lines), AEG-046 (Pure FP, zero I/O).
 */

import {
  COUNTRY_DIAL_RULES,
  DEFAULT_COUNTRY_CODE,
  JID_DOMAINS,
  UAE_LANDLINE_AREA_CODES,
} from './phoneCountryRules.constants.js';
import {
  isGroupJid,
  isLidJid,
  isValidUaeMobileDigits,
  maskPhoneForLog,
  salvagePhoneDigits,
  type SalvageResult,
} from './phoneNormalizer.fp.js';

export type PhoneClassification =
  | 'UAE_MOBILE'
  | 'INTL_MOBILE'
  | 'UAE_LANDLINE'
  | 'WHATSAPP_LID'
  | 'GROUP_JID'
  | 'INVALID';

export type PhoneRejectionReason =
  | 'empty_phone'
  | 'uae_landline_not_mobile'
  | 'invalid_uae_mobile_format'
  | 'group_or_broadcast_jid'
  | 'invalid_phone_format';

export interface PhoneValidationResult {
  readonly classification: PhoneClassification;
  readonly isWhatsappCallable: boolean;
  readonly e164: string | null;
  readonly digits: string | null;
  readonly cUsJid: string | null;
  readonly whatsappNetJid: string | null;
  readonly lidJid: string | null;
  readonly countryCode: string | null;
  readonly masked: string;
  readonly salvaged: boolean;
  readonly salvageReason?: SalvageResult['salvageReason'];
  readonly rejectionReason?: PhoneRejectionReason;
}

const UAE_LANDLINE_SET = new Set<string>(UAE_LANDLINE_AREA_CODES);

function isUaeLandlineDigits(digits: string): boolean {
  return (
    digits.startsWith(DEFAULT_COUNTRY_CODE) &&
    (digits.length === 11 || digits.length === 12) &&
    UAE_LANDLINE_SET.has(digits.slice(3, 4))
  );
}

function detectCountryCode(digits: string): string {
  for (const rule of COUNTRY_DIAL_RULES) {
    if (digits.startsWith(rule.dialCode)) {
      return rule.dialCode;
    }
  }
  return digits.slice(0, 2);
}

export function classifyPhoneTarget(raw: string | null | undefined): PhoneValidationResult {
  const trimmed = String(raw ?? '').trim();
  const masked = maskPhoneForLog(trimmed);

  if (!trimmed) {
    return {
      classification: 'INVALID',
      isWhatsappCallable: false,
      e164: null,
      digits: null,
      cUsJid: null,
      whatsappNetJid: null,
      lidJid: null,
      countryCode: null,
      masked,
      salvaged: false,
      rejectionReason: 'empty_phone',
    };
  }

  const lower = trimmed.toLowerCase();
  if (isLidJid(trimmed)) {
    const lidDigits = trimmed.slice(0, -JID_DOMAINS.LID.length).replace(/\D/g, '');
    return {
      classification: 'WHATSAPP_LID',
      isWhatsappCallable: false,
      e164: null,
      digits: lidDigits || null,
      cUsJid: null,
      whatsappNetJid: null,
      lidJid: trimmed,
      countryCode: null,
      masked,
      salvaged: false,
    };
  }

  if (
    isGroupJid(trimmed) ||
    lower.endsWith(JID_DOMAINS.BROADCAST) ||
    lower.endsWith(JID_DOMAINS.NEWSLETTER) ||
    lower.startsWith('status@')
  ) {
    return {
      classification: 'GROUP_JID',
      isWhatsappCallable: false,
      e164: null,
      digits: null,
      cUsJid: null,
      whatsappNetJid: null,
      lidJid: null,
      countryCode: null,
      masked,
      salvaged: false,
      rejectionReason: 'group_or_broadcast_jid',
    };
  }

  const salvaged = salvagePhoneDigits(trimmed);
  if (!salvaged) {
    return {
      classification: 'INVALID',
      isWhatsappCallable: false,
      e164: null,
      digits: null,
      cUsJid: null,
      whatsappNetJid: null,
      lidJid: null,
      countryCode: null,
      masked,
      salvaged: false,
      rejectionReason: 'invalid_phone_format',
    };
  }

  const { digits, e164 } = salvaged;

  if (isValidUaeMobileDigits(digits)) {
    return {
      classification: 'UAE_MOBILE',
      isWhatsappCallable: true,
      e164,
      digits,
      cUsJid: `${digits}${JID_DOMAINS.CUS}`,
      whatsappNetJid: `${digits}${JID_DOMAINS.WHATSAPP_NET}`,
      lidJid: null,
      countryCode: DEFAULT_COUNTRY_CODE,
      masked: maskPhoneForLog(digits),
      salvaged: salvaged.salvaged,
      salvageReason: salvaged.salvageReason,
    };
  }

  if (isUaeLandlineDigits(digits)) {
    return {
      classification: 'UAE_LANDLINE',
      isWhatsappCallable: false,
      e164,
      digits,
      cUsJid: null,
      whatsappNetJid: null,
      lidJid: null,
      countryCode: DEFAULT_COUNTRY_CODE,
      masked: maskPhoneForLog(digits),
      salvaged: salvaged.salvaged,
      salvageReason: salvaged.salvageReason,
      rejectionReason: 'uae_landline_not_mobile',
    };
  }

  if (digits.startsWith(DEFAULT_COUNTRY_CODE)) {
    return {
      classification: 'INVALID',
      isWhatsappCallable: false,
      e164: null,
      digits,
      cUsJid: null,
      whatsappNetJid: null,
      lidJid: null,
      countryCode: DEFAULT_COUNTRY_CODE,
      masked: maskPhoneForLog(digits),
      salvaged: false,
      rejectionReason: 'invalid_uae_mobile_format',
    };
  }

  return {
    classification: 'INTL_MOBILE',
    isWhatsappCallable: true,
    e164,
    digits,
    cUsJid: `${digits}${JID_DOMAINS.CUS}`,
    whatsappNetJid: `${digits}${JID_DOMAINS.WHATSAPP_NET}`,
    lidJid: null,
    countryCode: detectCountryCode(digits),
    masked: maskPhoneForLog(digits),
    salvaged: salvaged.salvaged,
    salvageReason: salvaged.salvageReason,
  };
}
