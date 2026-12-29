import { describe, it, expect } from 'vitest';
import { SimCircuitBreaker } from './simCircuitBreaker.js';

describe('SimCircuitBreaker (Point 35 & 94)', () => {
  it('trips to OPEN after 5 rapid failures in window and blocks attempts', () => {
    const breaker = new SimCircuitBreaker({ failureThreshold: 5, failureWindowMs: 600_000, cooldownMs: 900_000 });
    const t0 = 1_000_000;

    for (let i = 0; i < 4; i++) {
      expect(breaker.recordFailure('971505110636', t0 + i * 1000)).toBe('CLOSED');
      expect(breaker.canAttempt('971505110636', t0 + i * 1000)).toBe(true);
    }

    // 5th failure trips to OPEN
    expect(breaker.recordFailure('971505110636', t0 + 5000)).toBe('OPEN');
    expect(breaker.canAttempt('971505110636', t0 + 10_000)).toBe(false);
  });

  it('transitions to HALF_OPEN after cooldown and resets to CLOSED on success', () => {
    const breaker = new SimCircuitBreaker({ failureThreshold: 2, cooldownMs: 60_000 });
    const t0 = 1_000_000;

    breaker.recordFailure('971563616136', t0);
    breaker.recordFailure('971563616136', t0 + 100);
    expect(breaker.canAttempt('971563616136', t0 + 30_000)).toBe(false);

    // After 60s cooldown -> HALF_OPEN
    expect(breaker.canAttempt('971563616136', t0 + 61_000)).toBe(true);
    expect(breaker.getSnapshot('971563616136', t0 + 61_000).state).toBe('HALF_OPEN');

    // Success resets to CLOSED
    breaker.recordSuccess('971563616136');
    expect(breaker.getSnapshot('971563616136').state).toBe('CLOSED');
  });

  it('fuzzes 20 rapid disconnects without allowing runaway spawns', () => {
    const breaker = new SimCircuitBreaker();
    let allowedCount = 0;
    const t0 = 5_000_000;

    for (let i = 0; i < 20; i++) {
      if (breaker.canAttempt('971589969886', t0 + i * 500)) {
        allowedCount++;
        breaker.recordFailure('971589969886', t0 + i * 500);
      }
    }

    expect(allowedCount).toBe(5);
    expect(breaker.getSnapshot('971589969886', t0 + 10_000).state).toBe('OPEN');
  });
});
