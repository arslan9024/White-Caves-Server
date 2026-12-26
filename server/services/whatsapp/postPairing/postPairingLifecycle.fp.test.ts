import { describe, expect, it } from 'vitest';
import {
  canRunLockHygiene,
  computeReconnectBackoffMs,
  shouldFailFastToNeedsPairing,
} from './postPairingLifecycle.fp.js';

describe('postPairingLifecycle.fp', () => {
  it('blocks lock hygiene while READY and allows it otherwise', () => {
    expect(canRunLockHygiene('READY')).toBe(false);
    expect(canRunLockHygiene('AUTHENTICATED')).toBe(true);
    expect(canRunLockHygiene('NEEDS_PAIRING')).toBe(true);
  });

  it('fails fast on terminal reasons or exhausted attempts', () => {
    expect(shouldFailFastToNeedsPairing('LOGOUT', 1)).toBe(true);
    expect(shouldFailFastToNeedsPairing('429', 1)).toBe(true);
    expect(shouldFailFastToNeedsPairing('NAVIGATION', 5)).toBe(true);
    expect(shouldFailFastToNeedsPairing('NAVIGATION', 1)).toBe(false);
  });

  it('computes bounded exponential backoff', () => {
    expect(computeReconnectBackoffMs(1)).toBe(2000);
    expect(computeReconnectBackoffMs(2)).toBe(4000);
    expect(computeReconnectBackoffMs(5)).toBe(32000);
  });
});
