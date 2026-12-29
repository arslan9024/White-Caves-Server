import { describe, expect, it } from 'vitest';
import {
  classifyBootErrorCode,
  computeReconnectBackoffMs,
  parseCanonicalPhoneDigits,
  shouldAutoHealSim,
} from './watchdogPolicy.fp.js';

describe('watchdogPolicy.fp', () => {
  it('parses canonical phoneDigits', () => {
    expect(parseCanonicalPhoneDigits('971505760056')).toBe('971505760056');
    expect(parseCanonicalPhoneDigits('session-971505110636')).toBe('971505110636');
    expect(parseCanonicalPhoneDigits('invalid-entry')).toBeNull();
  });

  it('computes exponential backoff with ±20% jitter', () => {
    expect(computeReconnectBackoffMs(0, 5000, 300000, 0)).toBe(4000);
    expect(computeReconnectBackoffMs(0, 5000, 300000, 1)).toBe(6000);
    expect(computeReconnectBackoffMs(2, 5000, 300000, 0.5)).toBe(20000);
  });

  it('classifies boot error codes', () => {
    expect(classifyBootErrorCode('EPERM: operation not permitted')).toBe('LOCK_BUSY');
    expect(classifyBootErrorCode('SHA256 mismatch in tar')).toBe('VAULT_CORRUPT');
    expect(classifyBootErrorCode('AUTH_EXPIRED / logged_out')).toBe('AUTH_EXPIRED');
    expect(classifyBootErrorCode('Navigation timeout')).toBe('BROWSER_TIMEOUT');
  });

  it('evaluates shouldAutoHealSim with circuit breaker and locks', () => {
    expect(
      shouldAutoHealSim({
        phoneDigits: '971505110636',
        status: 'AUTH_EXPIRED',
        attemptCount: 0,
        lastAttemptAtMs: 0,
        nowMs: 100_000,
        isPaused: false,
        isLocked: false,
      }).shouldHeal
    ).toBe(false);

    expect(
      shouldAutoHealSim({
        phoneDigits: '971505110636',
        status: 'DISCONNECTED',
        attemptCount: 0,
        lastAttemptAtMs: 0,
        nowMs: 100_000,
        isPaused: false,
        isLocked: false,
      }).shouldHeal
    ).toBe(true);
  });
});
