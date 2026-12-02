import { describe, it, expect } from 'vitest';
import {
  normalizeUaePhone,
  toUaeWhatsAppJid,
  isWithinDubaiBusinessHours,
  computeHumanJitterMs,
  compute429BackoffMs,
} from './uaeJidNormalizer.fp.js';

describe('uaeJidNormalizer.fp', () => {
  it('normalizes valid UAE mobile numbers to 9715XXXXXXXX', () => {
    expect(normalizeUaePhone('+971 50 123 4567')).toBe('971501234567');
    expect(normalizeUaePhone('050-123-4567')).toBe('971501234567');
    expect(normalizeUaePhone('501234567')).toBe('971501234567');
    expect(normalizeUaePhone('12345')).toBeNull();
  });

  it('formats WhatsApp JIDs', () => {
    expect(toUaeWhatsAppJid('0501234567')).toBe('971501234567@s.whatsapp.net');
    expect(toUaeWhatsAppJid('invalid')).toBeNull();
  });

  it('enforces 09:00-20:30 Asia/Dubai business hours', () => {
    // 10:00 Dubai = 06:00 UTC
    expect(isWithinDubaiBusinessHours(new Date('2026-12-02T06:00:00Z'))).toBe(true);
    // 22:00 Dubai = 18:00 UTC
    expect(isWithinDubaiBusinessHours(new Date('2026-12-02T18:00:00Z'))).toBe(false);
  });

  it('computes bounded human jitter and 429 exponential backoff', () => {
    expect(computeHumanJitterMs(18000, 45000, 0)).toBe(18000);
    expect(computeHumanJitterMs(18000, 45000, 1)).toBe(45000);
    expect(compute429BackoffMs(0)).toBe(30000);
    expect(compute429BackoffMs(2)).toBe(120000);
    expect(compute429BackoffMs(10)).toBe(900000);
  });
});
