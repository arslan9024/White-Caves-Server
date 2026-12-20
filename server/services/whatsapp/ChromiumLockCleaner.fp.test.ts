import { describe, expect, it } from 'vitest';
import {
  CHROMIUM_LOCK_FILES,
  WWEBJS_HEARTBEAT_INTERVAL_MS,
  WWEBJS_MAX_RECOVERY_RETRIES,
  computeWwebjsBackoffMs,
  shouldEscalateToNeedsPairing,
} from './ChromiumLockCleaner.fp.js';

describe('ChromiumLockCleaner.fp', () => {
  it('exports required Chromium lock filenames and 60s heartbeat interval', () => {
    expect(CHROMIUM_LOCK_FILES).toContain('SingletonLock');
    expect(CHROMIUM_LOCK_FILES).toContain('SingletonSocket');
    expect(CHROMIUM_LOCK_FILES).toContain('SingletonCookie');
    expect(CHROMIUM_LOCK_FILES).toContain('DevToolsActivePort');
    expect(WWEBJS_HEARTBEAT_INTERVAL_MS).toBe(60_000);
    expect(WWEBJS_MAX_RECOVERY_RETRIES).toBe(5);
  });

  it('computes 5s -> 15s -> 45s -> 2m backoff schedule with deterministic jitter', () => {
    expect(computeWwebjsBackoffMs(1, 0.5)).toBe(5_000);
    expect(computeWwebjsBackoffMs(2, 0.5)).toBe(15_000);
    expect(computeWwebjsBackoffMs(3, 0.5)).toBe(45_000);
    expect(computeWwebjsBackoffMs(4, 0.5)).toBe(120_000);
    expect(computeWwebjsBackoffMs(5, 0.5)).toBe(120_000);
  });

  it('escalates to NEEDS_PAIRING at max retries (5)', () => {
    expect(shouldEscalateToNeedsPairing(4)).toBe(false);
    expect(shouldEscalateToNeedsPairing(5)).toBe(true);
  });
});
