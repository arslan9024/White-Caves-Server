import { describe, it, expect } from 'vitest';
import {
  CONSECUTIVE_ZERO_REPLY_LIMIT,
  evaluateCampaignPacing,
  getDailyWarmUpCap,
  getMasterCloserPostReviewDailyCap,
  recordInboundReply,
  recordOutboundSend,
} from './campaignPacing.fp.js';

describe('campaignPacing.fp', () => {
  it('ramps daily send caps by session age', () => {
    expect(getDailyWarmUpCap(0)).toBe(15);
    expect(getDailyWarmUpCap(1)).toBe(15);
    expect(getDailyWarmUpCap(2)).toBe(30);
    expect(getDailyWarmUpCap(3)).toBe(60);
    expect(getDailyWarmUpCap(5)).toBe(120);
    expect(getDailyWarmUpCap(7)).toBe(250);
  });

  it('blocks sends when daily warm-up cap is reached', () => {
    const decision = evaluateCampaignPacing({
      sessionAgeDays: 1,
      sentToday: 15,
      consecutiveZeroReplies: 2,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.autoPaused).toBe(false);
    expect(decision.reason).toBe('DAILY_WARMUP_CAP_REACHED');
    expect(decision.remainingToday).toBe(0);
  });

  it('auto-pauses when 40 consecutive messages receive 0 replies', () => {
    const decision = evaluateCampaignPacing({
      sessionAgeDays: 10,
      sentToday: 40,
      consecutiveZeroReplies: CONSECUTIVE_ZERO_REPLY_LIMIT,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.autoPaused).toBe(true);
    expect(decision.reason).toBe('CONSECUTIVE_ZERO_REPLY_PAUSE');
  });

  it('resets consecutiveZeroReplies on inbound reply', () => {
    let state = { sessionAgeDays: 4, sentToday: 0, consecutiveZeroReplies: 39 };
    state = recordOutboundSend(state);
    expect(state.consecutiveZeroReplies).toBe(40);
    expect(evaluateCampaignPacing(state).autoPaused).toBe(true);

    state = recordInboundReply(state);
    expect(state.consecutiveZeroReplies).toBe(0);
    expect(evaluateCampaignPacing(state).allowed).toBe(true);
  });

  it('enforces 7-day post-review warm-up caps for Master Closer (+971563616136)', () => {
    expect(getMasterCloserPostReviewDailyCap(1)).toBe(2);
    expect(getMasterCloserPostReviewDailyCap(2)).toBe(3);
    expect(getMasterCloserPostReviewDailyCap(3)).toBe(5);
    expect(getMasterCloserPostReviewDailyCap(4)).toBe(5);
    expect(getMasterCloserPostReviewDailyCap(5)).toBe(10);
    expect(getMasterCloserPostReviewDailyCap(7)).toBe(10);
    expect(getMasterCloserPostReviewDailyCap(8)).toBe(250);
  });
});
