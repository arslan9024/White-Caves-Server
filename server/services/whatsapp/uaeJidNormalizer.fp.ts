/**
 * uaeJidNormalizer.fp.ts — Pure FP module (AEG-046)
 *
 * Normalizes and validates UAE mobile numbers (9715XXXXXXXX) into WhatsApp JIDs,
 * computes human-like randomized send intervals (18s-45s), exponential backoff
 * on HTTP 429 / rate limits, and Dubai business-hour scheduling checks.
 */

export interface UaeJidNormalizationResult {
  valid: boolean;
  normalizedDigits: string | null;
  jid: string | null;
  reason?: string;
}

const UAE_MOBILE_REGEX = /^9715[024568]\d{7}$/;

/**
 * Pure FP: Normalize raw phone string into canonical UAE mobile digits (9715XXXXXXXX)
 * and WhatsApp JID (<digits>@s.whatsapp.net). Rejects landlines and malformed numbers.
 */
export function normalizeUaeMobileNumber(rawPhone: string | null | undefined): UaeJidNormalizationResult {
  if (!rawPhone || typeof rawPhone !== 'string') {
    return { valid: false, normalizedDigits: null, jid: null, reason: 'EMPTY_OR_NON_STRING_PHONE' };
  }

  let digits = rawPhone.replace(/\D/g, '');
  if (!digits) {
    return { valid: false, normalizedDigits: null, jid: null, reason: 'NO_DIGITS_FOUND' };
  }

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  if (digits.startsWith('05') && digits.length === 10) {
    digits = `971${digits.slice(1)}`;
  } else if (digits.startsWith('5') && digits.length === 9) {
    digits = `971${digits}`;
  }

  if (/^971[234679]\d{7}$/.test(digits) || /^0[234679]\d{7}$/.test(rawPhone.replace(/\D/g, ''))) {
    return { valid: false, normalizedDigits: null, jid: null, reason: 'UAE_LANDLINE_NOT_MOBILE' };
  }

  if (!UAE_MOBILE_REGEX.test(digits)) {
    return { valid: false, normalizedDigits: null, jid: null, reason: 'INVALID_UAE_MOBILE_FORMAT' };
  }

  return {
    valid: true,
    normalizedDigits: digits,
    jid: `${digits}@s.whatsapp.net`,
  };
}

export function isValidUaeMobileJid(rawPhone: string | null | undefined): boolean {
  return normalizeUaeMobileNumber(rawPhone).valid;
}

/**
 * Pure FP: Human-like randomized send interval between 18s and 45s.
 */
export function computeHumanSendIntervalMs(
  minMs = 18_000,
  maxMs = 45_000,
  randomFn: () => number = Math.random
): number {
  const safeMin = Math.max(0, minMs);
  const safeMax = Math.max(safeMin, maxMs);
  return Math.floor(safeMin + randomFn() * (safeMax - safeMin));
}

/**
 * Pure FP: Exponential backoff for HTTP 429 / rate-limit errors.
 */
export function computeRateLimitBackoffMs(
  attempt: number,
  baseMs = 5_000,
  maxMs = 300_000
): number {
  const safeAttempt = Math.max(1, attempt);
  return Math.min(maxMs, baseMs * Math.pow(2, safeAttempt - 1));
}

/**
 * Pure FP: Checks whether a given Date is within Dubai business hours (09:00-20:30 Asia/Dubai).
 */
export function isWithinDubaiCampaignHours(
  now: Date = new Date(),
  overrideQuietHours = false
): boolean {
  if (overrideQuietHours) return true;
  const dubaiTimeStr = now.toLocaleString('en-GB', {
    timeZone: 'Asia/Dubai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const [hourStr, minStr] = dubaiTimeStr.split(':');
  const totalMinutes = Number(hourStr) * 60 + Number(minStr);
  const startMinutes = 9 * 60; // 09:00
  const endMinutes = 20 * 60 + 30; // 20:30
  return totalMinutes >= startMinutes && totalMinutes <= endMinutes;
}
