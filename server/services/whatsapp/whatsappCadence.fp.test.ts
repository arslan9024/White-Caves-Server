import { describe, it, expect } from 'vitest';
import {
  computeTypingDurationMs,
  computeInterMessageDelayMs,
  DEFAULT_CADENCE_CONFIG,
} from './whatsappCadence.fp.js';

describe('whatsappCadence.fp', () => {
  it('clamps typing duration between minTypingMs and maxTypingMs', () => {
    expect(computeTypingDurationMs(0, 0)).toBe(DEFAULT_CADENCE_CONFIG.minTypingMs);
    expect(computeTypingDurationMs(5000, 1)).toBe(DEFAULT_CADENCE_CONFIG.maxTypingMs);
  });

  it('scales typing duration with message length and jitter', () => {
    const low = computeTypingDurationMs(80, 0);
    const high = computeTypingDurationMs(80, 1);
    expect(high).toBeGreaterThan(low);
    expect(low).toBeGreaterThanOrEqual(DEFAULT_CADENCE_CONFIG.minTypingMs);
    expect(high).toBeLessThanOrEqual(DEFAULT_CADENCE_CONFIG.maxTypingMs);
  });

  it('computes inter-message delay within configured bounds', () => {
    expect(computeInterMessageDelayMs(0)).toBe(DEFAULT_CADENCE_CONFIG.minDelayMs);
    expect(computeInterMessageDelayMs(1)).toBe(DEFAULT_CADENCE_CONFIG.maxDelayMs);
    expect(computeInterMessageDelayMs(0.5)).toBe(30_000);
  });
});
