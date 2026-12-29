import { describe, it, expect } from 'vitest';
import {
  sanitizePhoneForPairing,
  maskPhoneForLogs,
  parsePairingRateLimitError,
  formatPairingCacheEntry,
} from './pairingHelpers.fp';

describe('pairingHelpers.fp', () => {
  it('sanitizes E.164 phone numbers and masks logs', () => {
    expect(sanitizePhoneForPairing('+971 50-123-4567')).toBe('971501234567');
    expect(sanitizePhoneForPairing('00971501234567')).toBe('971501234567');
    expect(() => sanitizePhoneForPairing('12345')).toThrow(/INVALID_E164_DIGIT_LENGTH/);
    expect(maskPhoneForLogs('+971501239886')).toBe('+97150***9886');
  });

  it('parses rate limit errors with +15s safety buffer and formats cache entry', () => {
    const rl = parsePairingRateLimitError(new Error('Too many attempts, try again in 45 seconds'));
    expect(rl.isRateLimited).toBe(true);
    expect(rl.retryAfterSeconds).toBe(60);

    const entry = formatPairingCacheEntry('971505760056', '12345678', 60_000, 0);
    expect(entry.phoneDigits).toBe('971505760056');
    expect(entry.pairingCode).toBe('12345678');
    expect(entry.expiresAtIso).toBe('1970-01-01T00:01:00.000Z');
  });
});
