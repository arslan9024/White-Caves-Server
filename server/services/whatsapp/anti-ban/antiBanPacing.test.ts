import { describe, it, expect, vi } from 'vitest';
import {
  computeTypingDuration,
  splitTypingBursts,
  simulateTyping,
  MIN_TYPING_MS,
  MAX_TYPING_MS,
  computeCadenceGapMs,
  computeSimRemainingCooldownMs,
  DEFAULT_MIN_GAP_MS,
  DEFAULT_SIM_COOLDOWN_MS,
  InboundOutboundRatioGuard,
} from './index.js';

describe('WhatsApp Anti-Ban Pacing & Typing Simulator', () => {
  it('bounds computeTypingDuration between MIN_TYPING_MS and MAX_TYPING_MS', () => {
    for (let i = 0; i < 20; i++) {
      const shortDur = computeTypingDuration(5);
      expect(shortDur).toBeGreaterThanOrEqual(MIN_TYPING_MS);
      expect(shortDur).toBeLessThanOrEqual(MAX_TYPING_MS);

      const longDur = computeTypingDuration(500);
      expect(longDur).toBeGreaterThanOrEqual(MIN_TYPING_MS);
      expect(longDur).toBeLessThanOrEqual(MAX_TYPING_MS);
    }
  });

  it('splits typing duration into 2-3 bursts of at least 3000ms', () => {
    const bursts2 = splitTypingBursts(24_000);
    expect(bursts2.length).toBe(2);
    bursts2.forEach((b) => expect(b).toBeGreaterThanOrEqual(3_000));

    const bursts3 = splitTypingBursts(55_000);
    expect(bursts3.length).toBe(3);
    bursts3.forEach((b) => expect(b).toBeGreaterThanOrEqual(3_000));
  });

  it('simulateTyping supports skipDelay for fast verification and returns bounded duration', async () => {
    const sendPresenceUpdate = vi.fn().mockResolvedValue(undefined);
    const dur = await simulateTyping({ sendPresenceUpdate }, '971500000000@c.us', 40, { skipDelay: true });
    expect(dur).toBeGreaterThanOrEqual(MIN_TYPING_MS);
    expect(dur).toBeLessThanOrEqual(MAX_TYPING_MS);
  });

  it('computeCadenceGapMs enforces inter-message gap bounds and triggers micro-break every N sends', () => {
    const normal = computeCadenceGapMs({ consecutiveSent: 2, microBreakEvery: 3 });
    expect(normal.isMicroBreak).toBe(false);
    expect(normal.delayMs).toBeGreaterThanOrEqual(DEFAULT_MIN_GAP_MS);

    const microBreak = computeCadenceGapMs({
      consecutiveSent: 3,
      microBreakEvery: 3,
      microBreakMinMs: 600_000,
      microBreakMaxMs: 600_000,
    });
    expect(microBreak.isMicroBreak).toBe(true);
    expect(microBreak.delayMs).toBeGreaterThanOrEqual(DEFAULT_MIN_GAP_MS + 600_000);
  });

  it('computeSimRemainingCooldownMs enforces per-SIM cooldown', () => {
    const now = 1_000_000;
    expect(computeSimRemainingCooldownMs(undefined, DEFAULT_SIM_COOLDOWN_MS, now)).toBe(0);
    expect(computeSimRemainingCooldownMs(now - 120_000, DEFAULT_SIM_COOLDOWN_MS, now)).toBe(480_000);
    expect(computeSimRemainingCooldownMs(now - 700_000, DEFAULT_SIM_COOLDOWN_MS, now)).toBe(0);
  });

  it('InboundOutboundRatioGuard enforces >= 1:1 inbound-to-outbound before any outbound reply', () => {
    const guard = new InboundOutboundRatioGuard();
    expect(guard.canReplyWithInboundRatio(1)).toBe(false);
    guard.recordInbound();
    expect(guard.canReplyWithInboundRatio(1)).toBe(true);
    guard.recordOutbound();
    expect(guard.canReplyWithInboundRatio(1)).toBe(false);
  });
});
