import { describe, it, expect } from 'vitest';
import { RouteLatencyTracker } from './routeLatencyTracker.fp.js';

describe('routeLatencyTracker.fp — Per-Route P95/P99 Tracking', () => {
  it('computes P95 and P99 latencies accurately', () => {
    const tracker = new RouteLatencyTracker();
    for (let i = 1; i <= 100; i++) tracker.record('/api/aegis/health', i);
    expect(tracker.getStats('/api/aegis/health')).toEqual({ count: 100, p95Ms: 95, p99Ms: 99 });
  });
});
