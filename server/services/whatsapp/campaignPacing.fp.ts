/**
 * campaignPacing.fp.ts
 * Pure FP Dubai business-hour guard, human-jitter, and 429 rate-limit backoff helpers.
 * Extracted from uaeJidNormalizer.fp.ts so phone/JID logic lives solely in shared/phone/.
 * Governance: AEG-042 (< 350 lines), AEG-046 (Pure FP, zero I/O).
 */

export function isWithinDubaiBusinessHours(now: Date = new Date(Date.now())): boolean {
  const dubaiParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dubai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const hour = Number(dubaiParts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(dubaiParts.find((p) => p.type === 'minute')?.value ?? '0');
  const totalMinutes = hour * 60 + minute;
  return totalMinutes >= 9 * 60 && totalMinutes <= 20 * 60 + 30;
}

export const isWithinDubaiCampaignHours = isWithinDubaiBusinessHours;

export function computeHumanJitterMs(minMs = 18000, maxMs = 45000, rand = (Date.now() % 1000) / 1000): number {
  const clamped = Math.max(0, Math.min(1, rand));
  return Math.round(minMs + clamped * (maxMs - minMs));
}

export function computeHumanSendIntervalMs(
  minMs = 18000,
  maxMs = 45000,
  randOrFn: number | (() => number) = Math.random
): number {
  const r = typeof randOrFn === 'function' ? randOrFn() : randOrFn;
  return computeHumanJitterMs(minMs, maxMs, r);
}

export function compute429BackoffMs(attempt: number, baseMs = 30000, capMs = 900000): number {
  const exp = Math.min(attempt, 6);
  return Math.min(capMs, baseMs * Math.pow(2, exp));
}

export function computeRateLimitBackoffMs(attempt: number, baseMs = 30000, capMs = 900000): number {
  const exp = Math.min(Math.max(0, attempt - 1), 6);
  return Math.min(capMs, baseMs * Math.pow(2, exp));
}
