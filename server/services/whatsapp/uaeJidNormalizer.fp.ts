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

  const hour = Number(dubaiParts.find(p => p.type === 'hour')?.value ?? '0');
  const minute = Number(dubaiParts.find(p => p.type === 'minute')?.value ?? '0');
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

export const normalizeUaeMobileNumber = normalizeUaePhone;
export const isWithinDubaiCampaignHours = isWithinDubaiBusinessHours;
export const computeHumanSendIntervalMs = computeHumanJitterMs;
export const computeRateLimitBackoffMs = compute429BackoffMs;
