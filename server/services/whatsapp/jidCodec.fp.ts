/**
 * jidCodec.fp.ts — Pure FP E.164 international WhatsApp JID normalizer.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP)
 */

import { toWhatsAppJid } from '../../../shared/phone/index.js';

/**
 * Normalizes any valid E.164 international phone number (e.g. +971..., +91..., +974...)
 * into `<digits>@c.us`. Returns `null` for malformed lengths (< 8 or > 15 digits) or invalid prefixes.
 */
export function normalizeToWhatsAppJid(rawPhone: string): string | null {
  const jid = toWhatsAppJid(rawPhone, '@c.us');
  if (!jid || jid.endsWith('@lid')) return null;
  const digits = jid.slice(0, -5);
  return digits.length >= 8 && digits.length <= 15 ? jid : null;
}
