import { describe, expect, it } from 'vitest';
import { computeDynamicQuotaDelayMs } from '../services/whatsapp/quotaPacingMath.fp.js';

describe('quotaPacingMath.fp', () => {
  it('computes ~30-minute base gaps at 09:30 GST with dailyQuota=20 and sentToday=0', () => {
    const nowMs = Date.parse('2026-12-16T05:30:00.000Z'); // 09:30 GST (UTC+4)
    const result = computeDynamicQuotaDelayMs({
      nowMs,
      curfewEndHourGst: 19,
      curfewEndMinuteGst: 30,
      dailyQuota: 20,
      sentToday: 0,
      randomFn: () => 0.5, // 0 jitter
    });

    expect(result.remainingWindowMs).toBe(10 * 60 * 60 * 1000);
    expect(result.remainingQuota).toBe(20);
    expect(result.baseDelayMs).toBe(30 * 60 * 1000);
    expect(result.jitteredDelayMs).toBe(30 * 60 * 1000);
  });

  it('recalculates ~30-minute base gaps at 14:30 GST with 10 remaining quota', () => {
    const nowMs = Date.parse('2026-12-16T10:30:00.000Z'); // 14:30 GST (UTC+4)
    const result = computeDynamicQuotaDelayMs({
      nowMs,
      curfewEndHourGst: 19,
      curfewEndMinuteGst: 30,
      dailyQuota: 20,
      sentToday: 10,
      randomFn: () => 0.5,
    });

    expect(result.remainingWindowMs).toBe(5 * 60 * 60 * 1000);
    expect(result.remainingQuota).toBe(10);
    expect(result.baseDelayMs).toBe(30 * 60 * 1000);
    expect(result.jitteredDelayMs).toBe(30 * 60 * 1000);
  });

  it('doubles the required gap when PROBATION_2X_STRICT multiplier (2) is applied', () => {
    const nowMs = Date.parse('2026-12-16T05:30:00.000Z'); // 09:30 GST
    const result = computeDynamicQuotaDelayMs({
      nowMs,
      curfewEndHourGst: 19,
      curfewEndMinuteGst: 30,
      dailyQuota: 20,
      sentToday: 0,
      probationMultiplier: 2,
      randomFn: () => 0.5,
    });

    expect(result.baseDelayMs).toBe(60 * 60 * 1000);
    expect(result.jitteredDelayMs).toBe(60 * 60 * 1000);
  });

  it('keeps jitter within ±15% bounds and respects minFloorMs', () => {
    const nowMs = Date.parse('2026-12-16T05:30:00.000Z'); // 09:30 GST
    const minResult = computeDynamicQuotaDelayMs({
      nowMs,
      curfewEndHourGst: 19,
      curfewEndMinuteGst: 30,
      dailyQuota: 20,
      sentToday: 0,
      randomFn: () => 0, // -15%
    });
    const maxResult = computeDynamicQuotaDelayMs({
      nowMs,
      curfewEndHourGst: 19,
      curfewEndMinuteGst: 30,
      dailyQuota: 20,
      sentToday: 0,
      randomFn: () => 1, // +15%
    });

    expect(minResult.jitteredDelayMs).toBe(Math.round(30 * 60 * 1000 * 0.85));
    expect(maxResult.jitteredDelayMs).toBe(Math.round(30 * 60 * 1000 * 1.15));

    // Past curfew -> remainingWindowMs = 0, clamped to minFloorMs
    const afterCurfewMs = Date.parse('2026-12-16T16:00:00.000Z'); // 20:00 GST
    const floored = computeDynamicQuotaDelayMs({
      nowMs: afterCurfewMs,
      curfewEndHourGst: 19,
      curfewEndMinuteGst: 30,
      dailyQuota: 20,
      sentToday: 0,
      minFloorMs: 60_000,
      randomFn: () => 0, // -15% would be 51_000 without floor clamp
    });

    expect(floored.baseDelayMs).toBe(60_000);
    expect(floored.jitteredDelayMs).toBe(60_000);
  });
});
