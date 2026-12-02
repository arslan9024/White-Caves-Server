import { describe, it, expect } from 'vitest';
import {
  computeStigmergyScore,
  computeHomeostasisState,
  computeHebbianWeight,
} from './nidSignals.fp.js';

describe('NID Pure FP Signal Codecs (AEG-046)', () => {
  it('computes SURGE stigmergy score for recent high-intent lead', () => {
    const now = Date.UTC(2026, 11, 3, 10, 0, 0);
    const res = computeStigmergyScore({
      updatedAtMs: now - 15 * 60 * 1000,
      nowMs: now,
      text: 'Ready to buy villa today, can we schedule a viewing?',
    });
    expect(res.repelled).toBe(false);
    expect(res.tier).toBe('SURGE');
    expect(res.heat).toBeGreaterThanOrEqual(70);
    expect(res.nextSpecialistRole).toBe('sales_advisor');
  });

  it('repels leads with active human takeover or DNC opt-out', () => {
    const res = computeStigmergyScore({
      updatedAtMs: Date.now(),
      humanTakeoverActive: true,
      text: 'Urgent viewing today',
    });
    expect(res.repelled).toBe(true);
    expect(res.heat).toBe(0);
    expect(res.tier).toBe('DORMANT');
    expect(res.nextSpecialistRole).toBe('human_takeover');
  });

  it('evaluates GREEN, AMBER, and RED homeostasis states', () => {
    // 10:00 UTC = 14:00 Asia/Dubai (business hours)
    const dubaiAfternoon = Date.UTC(2026, 11, 3, 10, 0, 0);
    const green = computeHomeostasisState({
      apiErrorRate: 0.01,
      tokenBurnRatio: 0.3,
      whatsappSocketsHealthy: true,
      nowMs: dubaiAfternoon,
    });
    expect(green.mode).toBe('GREEN_ABUNDANT');
    expect(green.throttleFactor).toBe(1.0);

    const amber = computeHomeostasisState({
      apiErrorRate: 0.08,
      tokenBurnRatio: 0.4,
      whatsappSocketsHealthy: true,
      nowMs: dubaiAfternoon,
    });
    expect(amber.mode).toBe('AMBER_CONSERVE');

    const red = computeHomeostasisState({
      apiErrorRate: 0.01,
      tokenBurnRatio: 0.95,
      whatsappSocketsHealthy: false,
      nowMs: dubaiAfternoon,
    });
    expect(red.mode).toBe('RED_PROTECTIVE');
    expect(red.throttleFactor).toBe(0.25);
  });

  it('clamps Hebbian agent routing weight between 0.1 and 1.0', () => {
    const high = computeHebbianWeight({
      currentWeight: 0.8,
      conversions: 9,
      totalHandled: 10,
      accuracyScore: 0.95,
    });
    expect(high).toBeGreaterThan(0.8);
    expect(high).toBeLessThanOrEqual(1.0);

    const low = computeHebbianWeight({
      currentWeight: 0.15,
      conversions: 0,
      totalHandled: 10,
      accuracyScore: 0.1,
    });
    expect(low).toBeGreaterThanOrEqual(0.1);
    expect(low).toBeLessThan(0.15);
  });
});
