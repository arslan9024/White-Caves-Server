/**
 * jidCodec.fp.ts — Pure FP E.164 international WhatsApp JID normalizer.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP)
 */

/**
 * Normalizes any valid E.164 international phone number (e.g. +971..., +91..., +974...)
 * into `<digits>@c.us`. Returns `null` for malformed lengths (< 8 or > 15 digits) or invalid prefixes.
 */
export function normalizeToWhatsAppJid(rawPhone: string): string | null {
  const trimmed = String(rawPhone ?? '').trim();
  if (!trimmed) return null;

  if (trimmed.endsWith('@c.us')) {
    const digits = trimmed.slice(0, -5).replace(/\D/g, '');
    return digits.length >= 8 && digits.length <= 15 && !digits.startsWith('0')
      ? `${digits}@c.us`
      : null;
  }

  let digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('05') && digits.length === 10) {
    digits = `971${digits.slice(1)}`;
  }

  if (digits.length < 8 || digits.length > 15 || digits.startsWith('0')) {
    return null;
  }

  return `${digits}@c.us`;
}
