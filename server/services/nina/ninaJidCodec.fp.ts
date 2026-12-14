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

/**
 * Strips any WhatsApp JID domain (@c.us, @s.whatsapp.net, @lid, @g.us).
 */
export function stripJidDomain(jid: string | null | undefined): string {
  const trimmed = String(jid || '').trim();
  const atIdx = trimmed.indexOf('@');
  return atIdx === -1 ? trimmed : trimmed.slice(0, atIdx);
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
  if (lower.endsWith('@lid')) {
    const id = trimmed.slice(0, -4);
    return id.length > 6 ? `${id.slice(0, 3)}***${id.slice(-3)}@lid` : `***@lid`;
  }
  if (lower.endsWith('@g.us')) {
    const id = trimmed.slice(0, -5);
    return id.length > 6 ? `${id.slice(0, 3)}***${id.slice(-3)}@g.us` : `***@g.us`;
  }
  const maskedPhone = maskPhoneForLog(trimmed);
  if (maskedPhone !== '[INVALID_PHONE]') return maskedPhone;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 6) return `${digits.slice(0, 3)}***${digits.slice(-3)}`;
  return '[MASKED_TARGET]';
}

/**
 * Collapses repeated 971 prefixes (e.g., 97197150... -> 97150...).
 */
function collapseRepeatedUaePrefix(digits: string): string {
  let out = digits;
  while (/^971971\d{7,}$/.test(out)) {
    out = out.slice(3);
  }
  return out;
}

/**
 * Parses any raw phone, E.164, @c.us, @s.whatsapp.net, @lid, or @g.us target.
 */
export function parseNinaTarget(raw: string | null | undefined): ParsedNinaTarget {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { kind: 'INVALID' };

  const parsed = parseWhatsAppJid(trimmed);
  if (parsed.kind === 'lid') {
    const lidDigits = parsed.identifier.replace(/\D/g, '');
    if (!lidDigits) return { kind: 'INVALID' };
    return {
      kind: 'LID_JID',
      lidJid: `${parsed.identifier}@lid`,
      rawDigits: lidDigits,
    };
  }

  if (parsed.kind === 'group') {
    return { kind: 'GROUP_JID', rawDigits: parsed.identifier };
  }

  if (parsed.kind === 'broadcast' || parsed.kind === 'newsletter') {
    return { kind: 'INVALID' };
  }

  // Collapse double/triple 971 prefixes before UAE/E.164 normalization
  const rawDigitsOnly = parsed.identifier.replace(/\D/g, '');
  const collapsed = collapseRepeatedUaePrefix(
    rawDigitsOnly.startsWith('00') ? rawDigitsOnly.slice(2) : rawDigitsOnly
  );

  // Try UAE salvage / normalization first
  const salvaged = normalizeSalvageableUaePhone(collapsed);
  const uaeDigits = salvaged?.normalizedDigits ?? guessBestUaeMobileDigits(collapsed);
  if (uaeDigits) {
    const e164 = `+${uaeDigits}`;
    return {
      kind: parsed.raw.toLowerCase().endsWith('@c.us') ? 'CUS_JID' : 'UAE_PHONE',
      e164,
      cUsJid: toCUsJid(uaeDigits),
      rawDigits: uaeDigits,
    };
  }

  // Try international E.164 (7-15 digits)
  const e164Candidate = canonicalizePhone(
    parsed.identifier.startsWith('+') ? parsed.identifier : `+${collapsed}`
  );
  if (e164Candidate && E164_RE.test(e164Candidate)) {
    const digits = e164Candidate.slice(1);
    return {
      kind: parsed.raw.toLowerCase().endsWith('@c.us') ? 'CUS_JID' : 'INTL_PHONE',
      e164: e164Candidate,
      cUsJid: toCUsJid(digits),
      rawDigits: digits,
    };
  }

  return { kind: 'INVALID', rawDigits: rawDigitsOnly || undefined };
}
