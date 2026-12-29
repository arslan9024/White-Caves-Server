import { describe, it, expect } from 'vitest';
import {
  isSimBlockedFromAutoReconnect,
  evaluateReviewGuard,
  getProbationPacingCaps,
  PROBATION_DAILY_LIMIT,
  PROBATION_COOLDOWN_MULTIPLIER,
  PROBATION_PROMOTION_CLEAN_SENDS,
} from './fleetReviewGuard.fp.js';

describe('fleetReviewGuard.fp', () => {
  it('blocks UNDER_REVIEW SIMs from auto-reconnect', () => {
    expect(isSimBlockedFromAutoReconnect({ phoneDigits: '971501231234', status: 'UNDER_REVIEW' })).toBe(true);
    expect(
      isSimBlockedFromAutoReconnect({
        phoneDigits: '971501231234',
        status: 'DISCONNECTED',
        pacingMode: 'UNDER_REVIEW',
      }),
    ).toBe(true);
    expect(isSimBlockedFromAutoReconnect({ phoneDigits: '971501235678', status: 'DISCONNECTED' })).toBe(false);
  });

  it('exposes canManualClearReview and reviewGuardReason for UNDER_REVIEW SIMs', () => {
    const res = evaluateReviewGuard({ phoneDigits: '971501231234', status: 'UNDER_REVIEW' });
    expect(res.blockedFromAutoReconnect).toBe(true);
    expect(res.canManualClearReview).toBe(true);
    expect(res.reviewGuardReason).toContain('auto-reconnect');
  });

  it('enforces PROBATION_2X_STRICT until 15 consecutive clean sends, then promotes to STANDARD', () => {
    const probation = getProbationPacingCaps(PROBATION_PROMOTION_CLEAN_SENDS - 1);
    expect(probation.pacingMode).toBe('PROBATION_2X_STRICT');
    expect(probation.dailyLimit).toBe(PROBATION_DAILY_LIMIT);
    expect(probation.cooldownMultiplier).toBe(PROBATION_COOLDOWN_MULTIPLIER);
    expect(probation.promotedToStandard).toBe(false);

    const promoted = getProbationPacingCaps(PROBATION_PROMOTION_CLEAN_SENDS);
    expect(promoted.pacingMode).toBe('STANDARD');
    expect(promoted.dailyLimit).toBe(40);
    expect(promoted.cooldownMultiplier).toBe(1);
    expect(promoted.promotedToStandard).toBe(true);
  });
});
