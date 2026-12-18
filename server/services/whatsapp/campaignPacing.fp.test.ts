import { describe, expect, it } from 'vitest';
import {
  compute429BackoffMs,
  computeHumanJitterMs,
  computeHumanSendIntervalMs,
  computeRateLimitBackoffMs,
  isWithinDubaiBusinessHours,
} from './campaignPacing.fp.js';

describe('campaignPacing.fp', () => {
  it('evaluates Dubai business hours (09:00-20:30 GST)', () => {
    // 10:00 UTC = 14:00 GST (within business hours)
    expect(isWithinDubaiBusinessHours(new Date('2026-12-18T10:00:00Z'))).toBe(true);
    // 22:00 UTC = 02:00 GST (outside business hours)
    expect(isWithinDubaiBusinessHours(new Date('2026-12-18T22:00:00Z'))).toBe(false);
  });

  it('computes bounded human jitter intervals', () => {
    expect(computeHumanJitterMs(18000, 45000, 0)).toBe(18000);
    expect(computeHumanJitterMs(18000, 45000, 1)).toBe(45000);
    expect(computeHumanSendIntervalMs(18000, 45000, () => 0.5)).toBe(31500);
  });

  it('computes capped exponential backoff for 429 rate limits', () => {
    expect(compute429BackoffMs(0, 30000, 900000)).toBe(30000);
    expect(computeRateLimitBackoffMs(1, 30000, 900000)).toBe(30000);
    expect(computeRateLimitBackoffMs(10, 30000, 900000)).toBe(900000);
  });
});
