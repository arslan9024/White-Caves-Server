import { describe, expect, it } from 'vitest';
import {
  classifyBootErrorCode,
  computeReconnectBackoffMs,
  parseCanonicalSimIndex,
  shouldAutoHealSim,
} from './watchdogPolicy.fp.js';

describe('watchdogPolicy.fp', () => {
  it('parses canonical SIM indices', () => {
    expect(parseCanonicalSimIndex('sim-0')).toBe(0);
    expect(parseCanonicalSimIndex('session-sim-12')).toBe(12);
    expect(parseCanonicalSimIndex('invalid-sim')).toBeNull();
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
        simId: 'sim-1',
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
        simId: 'sim-1',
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
