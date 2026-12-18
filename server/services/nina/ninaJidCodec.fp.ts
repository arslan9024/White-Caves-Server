/**
 * ninaJidCodec.fp.ts
 * Pure functional bidirectional JID & phone codec for Nina Intelligence.
 * AEGIS V6.0: AEG-042 (<350 lines), AEG-043-P (log masking), AEG-046 (pure FP).
 */

import {
  guessBestUaeMobileDigits,
  isLidJid,
  parseWhatsAppJid,
} from './jidNormalization.fp.js';
import {
  canonicalizePhone,
  inspectPhone,
  maskPhoneForLog,
} from '../ai/phoneNormalizer.fp.js';
import { normalizeSalvageableUaePhone } from '../linda/uaePhoneNormalizer.fp.js';

export {
  guessBestUaeMobileDigits,
  isLidJid,
  parseWhatsAppJid,
  canonicalizePhone,
  inspectPhone,
  maskPhoneForLog,
  normalizeSalvageableUaePhone,
};

export type NinaTargetKind =
  | 'UAE_PHONE'
  | 'INTL_PHONE'
  | 'CUS_JID'
  | 'LID_JID'
  | 'GROUP_JID'
  | 'INVALID';

export interface ParsedNinaTarget {
  kind: NinaTargetKind;
  e164?: string;
  cUsJid?: string;
  lidJid?: string;
  rawDigits?: string;
}

const E164_RE = /^\+[1-9]\d{6,14}$/;

import {
  classifyPhoneTarget,
  maskPhoneForLog as sharedMaskPhoneForLog,
  stripJidDomain as sharedStripJidDomain,
} from '../../../shared/phone/index.js';

/**
 * Strips any WhatsApp JID domain (@c.us, @s.whatsapp.net, @lid, @g.us).
 */
export function stripJidDomain(jid: string | null | undefined): string {
  return sharedStripJidDomain(jid);
}

/**
 * Formats an E.164 or digit string to `<digits>@c.us`.
 */
export function toCUsJid(e164OrDigits: string): string {
  const digits = stripJidDomain(e164OrDigits).replace(/\D/g, '');
  return digits ? `${digits}@c.us` : '';
}

/**
 * Formats an E.164 or digit string to `<digits>@s.whatsapp.net`.
 */
export function toWhatsappNetJid(e164OrDigits: string): string {
  const digits = stripJidDomain(e164OrDigits).replace(/\D/g, '');
  return digits ? `${digits}@s.whatsapp.net` : '';
}

/**
 * AEG-043-P: Masks any phone number, JID, or LID before logging.
 */
export function maskJidForLog(input: string | null | undefined): string {
  const trimmed = String(input || '').trim();
  if (!trimmed) return '[EMPTY_TARGET]';
  const lower = trimmed.toLowerCase();
  if (lower.endsWith('@lid') || lower.endsWith('@g.us')) {
    return sharedMaskPhoneForLog(trimmed);
  }
  const maskedPhone = maskPhoneForLog(trimmed);
  if (maskedPhone !== '[INVALID_PHONE]') return maskedPhone;
  return sharedMaskPhoneForLog(trimmed);
}

/**
 * Parses any raw phone, E.164, @c.us, @s.whatsapp.net, @lid, or @g.us target.
 */
export function parseNinaTarget(raw: string | null | undefined): ParsedNinaTarget {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { kind: 'INVALID' };

  const validated = classifyPhoneTarget(trimmed);
  if (validated.classification === 'WHATSAPP_LID') {
    if (!validated.digits) return { kind: 'INVALID' };
    return {
      kind: 'LID_JID',
      lidJid: validated.lidJid ?? trimmed,
      rawDigits: validated.digits,
    };
  }
  if (validated.classification === 'GROUP_JID') {
    return { kind: 'GROUP_JID', rawDigits: stripJidDomain(trimmed) };
  }
  if (validated.isWhatsappCallable && validated.digits && validated.e164) {
    const isCus = trimmed.toLowerCase().endsWith('@c.us');
    return {
      kind: isCus ? 'CUS_JID' : validated.classification === 'UAE_MOBILE' ? 'UAE_PHONE' : 'INTL_PHONE',
      e164: validated.e164,
      cUsJid: validated.cUsJid ?? toCUsJid(validated.digits),
      rawDigits: validated.digits,
    };
  }
  const fallbackDigits = stripJidDomain(trimmed).replace(/\D/g, '');
  return { kind: 'INVALID', rawDigits: fallbackDigits || undefined };
}
