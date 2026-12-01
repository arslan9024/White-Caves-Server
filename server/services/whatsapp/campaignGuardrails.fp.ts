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
const DNC_ARABIC_NO_REGEX = /(^|\s)لا(\s|$|[.!؟،])/;

/**
 * Adaptive 25s-65s jitter pacing to avoid WhatsApp anti-ban rate spikes.
 */
export function computeAdaptiveJitterDelayMs(randomUnit = Math.random()): number {
  const clamped = Math.min(1, Math.max(0, randomUnit));
  return Math.round(
    CAMPAIGN_JITTER_MIN_MS + clamped * (CAMPAIGN_JITTER_MAX_MS - CAMPAIGN_JITTER_MIN_MS)
  );
}

/**
 * Enforces 09:00-20:30 Asia/Dubai outreach window.
 * Returns true when current Dubai time is within 09:00 <= t < 20:30.
 */
export function isWithinDubaiQuietHours(now = new Date()): boolean {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dubai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const hour = Number(parts.find(p => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find(p => p.type === 'minute')?.value ?? '0');
  const totalMinutes = hour * 60 + minute;
  const startMinutes = 9 * 60; // 09:00
  const endMinutes = 20 * 60 + 30; // 20:30
  return totalMinutes >= startMinutes && totalMinutes < endMinutes;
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
