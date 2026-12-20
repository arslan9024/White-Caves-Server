/**
 * campaignGuardrails.fp.ts
 * Pure FP guardrails for WhatsApp campaign pacing, Dubai quiet hours,
 * instant DNC keyword suppression, and campaignId isolation (AEG-046).
 * Zero I/O imports.
 */

export const CAMPAIGN_JITTER_MIN_MS = 25_000;
export const CAMPAIGN_JITTER_MAX_MS = 65_000;
export const IMRAN_CAMPAIGN_ID = 'imran-campaign';
export const DEFAULT_LINDA_CAMPAIGN_ID = 'camp-damac-hills-2';

const DNC_EXACT_OR_WORD_REGEX = /\b(stop|unsubscribe)\b/i;
const DNC_ARABIC_NO_REGEX = /(^|\s)(لا|لا ترسل|توقف|الغاء|إلغاء)(\s|$|[.!؟،])/;

/**
 * Gaussian 25s-65s jitter pacing (Box-Muller) to avoid WhatsApp anti-ban rate spikes.
 */
export function computeAdaptiveJitterDelayMs(
  u1 = ((Date.now() % 997) + 1) / 998,
  u2 = ((Date.now() % 991) + 1) / 992
): number {
  const safeU1 = Math.max(1e-7, Math.min(1, u1));
  const safeU2 = Math.max(0, Math.min(1, u2));
  const z = Math.sqrt(-2.0 * Math.log(safeU1)) * Math.cos(2.0 * Math.PI * safeU2);
  const gaussianMs = 45_000 + z * 10_000;
  return Math.round(Math.min(CAMPAIGN_JITTER_MAX_MS, Math.max(CAMPAIGN_JITTER_MIN_MS, gaussianMs)));
}

/**
 * Enforces Friday Jummah pause (12:00-14:15 Asia/Dubai).
 */
export function isFridayJummahPause(now = new Date(Date.now())): boolean {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dubai',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const weekday = parts.find((p: any) => p.type === 'weekday')?.value ?? '';
  if (weekday !== 'Fri') return false;
  const hour = Number(parts.find((p: any) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p: any) => p.type === 'minute')?.value ?? '0');
  const totalMinutes = hour * 60 + minute;
  return totalMinutes >= 12 * 60 && totalMinutes < 14 * 60 + 15;
}

/**
 * Pure circuit-breaker check for 429, 403, or socket disconnect errors.
 */
export function shouldTripCircuitBreaker(statusOrError: number | string): boolean {
  if (typeof statusOrError === 'number') {
    return statusOrError === 429 || statusOrError === 403;
  }
  const normalized = String(statusOrError || '').toLowerCase();
  return (
    normalized.includes('429') ||
    normalized.includes('403') ||
    normalized.includes('disconnect') ||
    normalized.includes('rate limit')
  );
}

/**
 * Enforces 09:00-20:30 Asia/Dubai outreach window.
 * Returns true when current Dubai time is OUTSIDE 09:00 <= t < 20:30 (i.e. quiet hours active).
 */
export function isWithinDubaiQuietHours(now = new Date(Date.now())): boolean {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dubai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const hour = Number(parts.find((p: any) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p: any) => p.type === 'minute')?.value ?? '0');
  const totalMinutes = hour * 60 + minute;
  const startMinutes = 9 * 60; // 09:00
  const endMinutes = 20 * 60 + 30; // 20:30
  return !(totalMinutes >= startMinutes && totalMinutes < endMinutes);
}

/**
 * Instant DNC opt-out detection for STOP, UNSUBSCRIBE, and Arabic لا.
 */
export function isDncOptOutKeyword(messageText: string): boolean {
  const trimmed = String(messageText || '').trim();
  if (!trimmed) return false;
  if (trimmed === 'لا') return true;
  return DNC_EXACT_OR_WORD_REGEX.test(trimmed) || DNC_ARABIC_NO_REGEX.test(trimmed);
}

/**
 * Enforces campaignId metadata handoff into Linda while preserving imran-campaign isolation.
 */
export function resolveCampaignIdMetadata(campaignId?: string): {
  campaignId: string;
  isImranIsolated: boolean;
} {
  const normalized = String(campaignId || '').trim();
  if (normalized === IMRAN_CAMPAIGN_ID) {
    return { campaignId: IMRAN_CAMPAIGN_ID, isImranIsolated: true };
  }
  return {
    campaignId: normalized || DEFAULT_LINDA_CAMPAIGN_ID,
    isImranIsolated: false,
  };
}
