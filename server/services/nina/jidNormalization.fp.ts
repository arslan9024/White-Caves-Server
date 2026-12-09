/**
 * jidNormalization.fp.ts
 * Pure functional helpers for WhatsApp JID classification and UAE MSISDN normalization (AEG-046).
 */

export type WhatsAppJidKind = 'msisdn' | 'lid' | 'group' | 'broadcast' | 'newsletter' | 'raw';

export interface ParsedWhatsAppJid {
  raw: string;
  kind: WhatsAppJidKind;
  identifier: string;
}

export function isLidJid(rawJid: string): boolean {
  return String(rawJid || '').trim().toLowerCase().endsWith('@lid');
}

export function parseWhatsAppJid(rawJid: string): ParsedWhatsAppJid {
  const trimmed = String(rawJid || '').trim();
  const lower = trimmed.toLowerCase();
  if (lower.endsWith('@lid')) {
    return { raw: trimmed, kind: 'lid', identifier: trimmed.slice(0, -4) };
  }
  if (lower.endsWith('@s.whatsapp.net') || lower.endsWith('@c.us')) {
    const idx = trimmed.indexOf('@');
    return { raw: trimmed, kind: 'msisdn', identifier: trimmed.slice(0, idx) };
  }
  if (lower.endsWith('@g.us')) {
    return { raw: trimmed, kind: 'group', identifier: trimmed.slice(0, -5) };
  }
  if (lower.endsWith('@broadcast') || lower.startsWith('status@')) {
    return { raw: trimmed, kind: 'broadcast', identifier: trimmed };
  }
  if (lower.endsWith('@newsletter')) {
    return { raw: trimmed, kind: 'newsletter', identifier: trimmed.slice(0, -11) };
  }
  return { raw: trimmed, kind: 'raw', identifier: trimmed };
}

/**
 * Attempts to extract and normalize the best working UAE mobile number (9715XXXXXXXX)
 * from messy formats (00971..., 05..., 5..., or @s.whatsapp.net).
 * Returns null for @lid JIDs or non-UAE numbers.
 */
export function guessBestUaeMobileDigits(rawPhone: string): string | null {
  const parsed = parseWhatsAppJid(rawPhone);
  if (parsed.kind === 'lid' || parsed.kind === 'group' || parsed.kind === 'broadcast' || parsed.kind === 'newsletter') {
    return null;
  }

  const candidates = parsed.identifier
    .split(/[/,;|]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  for (const candidate of candidates) {
    let digits = candidate.replace(/\D/g, '');
    if (digits.startsWith('00')) {
      digits = digits.slice(2);
    }
    if (/^05\d{8}$/.test(digits)) {
      digits = `971${digits.slice(1)}`;
    } else if (/^5\d{8}$/.test(digits)) {
      digits = `971${digits}`;
    }
    if (/^9715\d{8}$/.test(digits)) {
      return digits;
    }
  }
  return null;
}
