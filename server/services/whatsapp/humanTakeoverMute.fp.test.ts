// server/services/whatsapp/humanTakeoverMute.fp.test.ts
import { describe, expect, it } from 'vitest';
import { checkHumanTakeoverMute, DEFAULT_HUMAN_TAKEOVER_MUTE_MS } from './humanTakeoverMute.fp.js';

describe('checkHumanTakeoverMute', () => {
  it('returns unmuted when no human reply timestamp exists', () => {
    expect(checkHumanTakeoverMute(null, 1_000_000)).toEqual({ muted: false, remainingMs: 0 });
  });

  it('mutes bot for 30 minutes after a human reply', () => {
    const replyAt = 1_000_000;
    const res = checkHumanTakeoverMute(replyAt, replyAt + 10 * 60 * 1000);
    expect(res.muted).toBe(true);
    expect(res.remainingMs).toBe(20 * 60 * 1000);
  });

  it('unmutes bot once 30 minutes have elapsed', () => {
    const replyAt = 1_000_000;
    const res = checkHumanTakeoverMute(replyAt, replyAt + DEFAULT_HUMAN_TAKEOVER_MUTE_MS);
    expect(res).toEqual({ muted: false, remainingMs: 0 });
  });
});
