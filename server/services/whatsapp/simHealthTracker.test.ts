import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import { SimHealthTracker } from './simHealthTracker.js';

describe('SimHealthTracker — Health Score & Persistent Exponential Backoff', () => {
  const tempFile = path.join(os.tmpdir(), `sim-health-test-${Date.now()}.json`);

  afterEach(() => {
    if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
  });

  it('applies 5m -> 15m -> 1h exponential backoff on consecutive 429/403 errors and persists across restarts', () => {
    const now = 1_700_000_000_000;
    const t1 = new SimHealthTracker(tempFile);

    const e1 = t1.recordError('+971553633595', true, now);
    expect(e1.cooldownMs).toBe(5 * 60_000);

    const e2 = t1.recordError('+971553633595', true, now);
    expect(e2.cooldownMs).toBe(15 * 60_000);

    const e3 = t1.recordError('+971553633595', true, now);
    expect(e3.cooldownMs).toBe(60 * 60_000);

    const t2 = new SimHealthTracker(tempFile);
    expect(t2.getCooldownUntil('+971553633595')).toBe(now + 60 * 60_000);
    expect(t2.getHealth('+971553633595').healthScore).toBeLessThan(100);

    t2.resetCooldown('+971553633595');
    expect(t2.getCooldownUntil('+971553633595')).toBe(0);
  });

  it('computes health score from delivery rate and latency', () => {
    const t = new SimHealthTracker(tempFile);
    const h1 = t.recordSendSuccess('+971589969886', 450, true);
    expect(h1.healthScore).toBe(100);
    expect(h1.avgLatencyMs).toBe(450);
  });
});
