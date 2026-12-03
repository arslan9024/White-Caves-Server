/**
 * UAE JID Normalizer, Business-Hour Guard & Human-Jitter Helpers (Pure FP)
 * Enforces AEG-046 Hybrid OOP/FP separation for Linda WhatsApp outreach.
 */

export function normalizeUaePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, '');
  if (/^9715\d{8}$/.test(digits)) return digits;
  if (/^05\d{8}$/.test(digits)) return `971${digits.slice(1)}`;
  if (/^5\d{8}$/.test(digits)) return `971${digits}`;
  return null;
}

export function toUaeWhatsAppJid(raw: string | null | undefined): string | null {
  const normalized = normalizeUaePhone(raw);
  return normalized ? `${normalized}@s.whatsapp.net` : null;
}

export function isWithinDubaiBusinessHours(now: Date = new Date()): boolean {
  const dubaiParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dubai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const hour = Number(dubaiParts.find((p: any) => p.type === 'hour')?.value ?? '0');
  const minute = Number(dubaiParts.find((p: any) => p.type === 'minute')?.value ?? '0');
  const totalMinutes = hour * 60 + minute;
  return totalMinutes >= 9 * 60 && totalMinutes <= 20 * 60 + 30;
}

export function computeHumanJitterMs(minMs = 18000, maxMs = 45000, rand = Math.random()): number {
  const clamped = Math.max(0, Math.min(1, rand));
  return Math.round(minMs + clamped * (maxMs - minMs));
}

export function compute429BackoffMs(attempt: number, baseMs = 30000, capMs = 900000): number {
  const exp = Math.min(attempt, 6);
  return Math.min(capMs, baseMs * Math.pow(2, exp));
}

export function normalizeUaeMobileNumber(raw: string | null | undefined): {
  valid: boolean;
  normalizedDigits: string | null;
  jid: string | null;
  reason?: string;
} {
  const digits = String(raw ?? '').replace(/\D/g, '');
  const normalized = normalizeUaePhone(raw);
  if (normalized) {
    return { valid: true, normalizedDigits: normalized, jid: `${normalized}@s.whatsapp.net` };
  }
  if (/^(04|02|03|06|07|09|9714|9712|9713|9716|9717|9719)/.test(digits)) {
    return { valid: false, normalizedDigits: null, jid: null, reason: 'UAE_LANDLINE_NOT_MOBILE' };
  }
  return { valid: false, normalizedDigits: null, jid: null, reason: 'INVALID_UAE_MOBILE' };
}

export const isWithinDubaiCampaignHours = isWithinDubaiBusinessHours;

export function computeHumanSendIntervalMs(
  minMs = 18000,
  maxMs = 45000,
  randOrFn: number | (() => number) = Math.random
): number {
  const r = typeof randOrFn === 'function' ? randOrFn() : randOrFn;
  return computeHumanJitterMs(minMs, maxMs, r);
}

export function computeRateLimitBackoffMs(attempt: number, baseMs = 30000, capMs = 900000): number {
  const exp = Math.min(Math.max(0, attempt - 1), 6);
  return Math.min(capMs, baseMs * Math.pow(2, exp));
}
