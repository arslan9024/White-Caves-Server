import { describe, it, expect } from 'vitest';
import { SlidingWindowRateLimiter } from './rateLimitGuard.fp.js';

describe('rateLimitGuard.fp — Auth/Finance Brute-Force Protection', () => {
  it('blocks requests exceeding maxRequests within the sliding window', () => {
    const limiter = new SlidingWindowRateLimiter(2, 60_000);
    const t0 = 1_700_000_000_000;
    expect(limiter.allow('ip:1.2.3.4', t0)).toBe(true);
    expect(limiter.allow('ip:1.2.3.4', t0 + 100)).toBe(true);
    expect(limiter.allow('ip:1.2.3.4', t0 + 200)).toBe(false);
    expect(limiter.allow('ip:1.2.3.4', t0 + 61_000)).toBe(true);
  });
});
