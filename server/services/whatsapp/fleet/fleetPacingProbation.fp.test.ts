import { describe, expect, it } from 'vitest';
import {
  computeDynamicQuotaSpreadMs,
  evaluateCampaignDryRun,
  evaluateProbationTransition,
  isWithinGstCurfew,
  PROBATION_2X_STRICT_DAILY_CAP,
  PROBATION_RECOVERY_CLEAN_SENDS,
  STANDARD_DAILY_CAP,
  UNDER_REVIEW_DAILY_CAP,
  type SimProbationState,
} from './fleetPacingProbation.fp.js';

// 2026-12-16T12:00:00+04:00 (inside 09:30-19:30 GST)
const INSIDE_GST_MS = Date.parse('2026-12-16T12:00:00+04:00');
// 2026-12-16T21:00:00+04:00 (outside 09:30-19:30 GST)
const OUTSIDE_GST_MS = Date.parse('2026-12-16T21:00:00+04:00');

describe('fleetPacingProbation.fp', () => {
  it('enforces 09:30-19:30 GST curfew window', () => {
    const inside = isWithinGstCurfew(INSIDE_GST_MS);
    expect(inside.withinWindow).toBe(true);
    expect(inside.curfewActive).toBe(false);
    expect(inside.curfewWindowGst).toBe('09:30–19:30');

    const outside = isWithinGstCurfew(OUTSIDE_GST_MS);
    expect(outside.withinWindow).toBe(false);
    expect(outside.curfewActive).toBe(true);
  });

  it('computes dynamic quota-spread with 2x probation multiplier and blocks outside curfew or exhausted quota', () => {
    const std = computeDynamicQuotaSpreadMs({
      sentToday: 10,
      dailyLimit: STANDARD_DAILY_CAP,
      pacingMode: 'STANDARD',
      nowMs: INSIDE_GST_MS,
      jitterFactor: 0,
    });
    expect(std.allowed).toBe(true);

    const prob = computeDynamicQuotaSpreadMs({
      sentToday: 10,
      dailyLimit: STANDARD_DAILY_CAP,
      pacingMode: 'PROBATION_2X_STRICT',
      nowMs: INSIDE_GST_MS,
      jitterFactor: 0,
    });
    expect(prob.allowed).toBe(true);
    expect(prob.baseIntervalMs).toBe(std.baseIntervalMs * 2);

    const curfewBlocked = computeDynamicQuotaSpreadMs({
      sentToday: 0,
      dailyLimit: STANDARD_DAILY_CAP,
      pacingMode: 'STANDARD',
      nowMs: OUTSIDE_GST_MS,
    });
    expect(curfewBlocked.allowed).toBe(false);
    expect(curfewBlocked.reason).toBe('GST_CURFEW_ACTIVE');

    const quotaBlocked = computeDynamicQuotaSpreadMs({
      sentToday: 40,
      dailyLimit: STANDARD_DAILY_CAP,
      pacingMode: 'STANDARD',
      nowMs: INSIDE_GST_MS,
    });
    expect(quotaBlocked.allowed).toBe(false);
    expect(quotaBlocked.reason).toBe('DAILY_QUOTA_EXHAUSTED');
  });

  it('auto-recovers UNDER_REVIEW -> PROBATION_2X_STRICT -> STANDARD after 15 clean sends', () => {
    let state: SimProbationState = {
      pacingMode: 'STANDARD',
      sentToday: 5,
      dailyLimit: STANDARD_DAILY_CAP,
      consecutiveCleanSends: 3,
      recoveryThreshold: PROBATION_RECOVERY_CLEAN_SENDS,
      nextEligibleAtMs: INSIDE_GST_MS,
    };

    const disconnect = evaluateProbationTransition(state, { type: 'DISCONNECT_OR_ERROR' });
    expect(disconnect.transitioned).toBe(true);
    expect(disconnect.nextState.pacingMode).toBe('UNDER_REVIEW');
    expect(disconnect.nextState.dailyLimit).toBe(UNDER_REVIEW_DAILY_CAP);
    expect(disconnect.nextState.consecutiveCleanSends).toBe(0);

    const reconnect = evaluateProbationTransition(disconnect.nextState, { type: 'RECONNECT_VERIFIED' });
    expect(reconnect.transitioned).toBe(true);
    expect(reconnect.nextState.pacingMode).toBe('PROBATION_2X_STRICT');
    expect(reconnect.nextState.dailyLimit).toBe(PROBATION_2X_STRICT_DAILY_CAP);
    expect(reconnect.nextState.consecutiveCleanSends).toBe(0);

    state = reconnect.nextState;
    for (let i = 1; i < PROBATION_RECOVERY_CLEAN_SENDS; i++) {
      const step = evaluateProbationTransition(state, { type: 'ACK_CONFIRMED', ack: 1 });
      expect(step.transitioned).toBe(false);
      state = step.nextState;
    }

    const promoted = evaluateProbationTransition(state, { type: 'ACK_CONFIRMED', ack: 1 });
    expect(promoted.transitioned).toBe(true);
    expect(promoted.fromMode).toBe('PROBATION_2X_STRICT');
    expect(promoted.toMode).toBe('STANDARD');
    expect(promoted.nextState.dailyLimit).toBe(STANDARD_DAILY_CAP);
    expect(promoted.nextState.consecutiveCleanSends).toBe(15);
  });

  it('dry-run catches curfew, UNDER_REVIEW, quota exhaustion, and AEG-043-P leaks without mutating state', () => {
    const cleanState: SimProbationState = {
      pacingMode: 'STANDARD',
      sentToday: 10,
      dailyLimit: STANDARD_DAILY_CAP,
      consecutiveCleanSends: 0,
      recoveryThreshold: 15,
      nextEligibleAtMs: INSIDE_GST_MS,
    };

    const okRes = evaluateCampaignDryRun({
      simState: cleanState,
      messagePayload: 'Hi, checking if your DH2 villa is still available for rent.',
      nowMs: INSIDE_GST_MS,
    });
    expect(okRes.ok).toBe(true);
    expect(okRes.dryRun).toBe(true);
    expect(okRes.violations).toEqual([]);
    expect(cleanState.sentToday).toBe(10);

    const curfewRes = evaluateCampaignDryRun({
      simState: cleanState,
      messagePayload: 'Hi, checking availability.',
      nowMs: OUTSIDE_GST_MS,
    });
    expect(curfewRes.ok).toBe(false);
    expect(curfewRes.violations).toContain('GST_CURFEW_ACTIVE');

    const underReviewRes = evaluateCampaignDryRun({
      simState: { ...cleanState, pacingMode: 'UNDER_REVIEW', dailyLimit: 0 },
      messagePayload: 'Hi, checking availability.',
      nowMs: INSIDE_GST_MS,
    });
    expect(underReviewRes.ok).toBe(false);
    expect(underReviewRes.violations).toContain('SIM_UNDER_REVIEW');

    const exhaustedRes = evaluateCampaignDryRun({
      simState: { ...cleanState, sentToday: 40 },
      messagePayload: 'Hi, checking availability.',
      nowMs: INSIDE_GST_MS,
    });
    expect(exhaustedRes.ok).toBe(false);
    expect(exhaustedRes.violations).toContain('DAILY_QUOTA_EXHAUSTED');

    const leakRes = evaluateCampaignDryRun({
      simState: cleanState,
      messagePayload: 'White Caves: Unit 402 DEWA 12345678 is ready.',
      nowMs: INSIDE_GST_MS,
    });
    expect(leakRes.ok).toBe(false);
    expect(leakRes.violations).toContain('AEG_043P_PLOT_OR_UNIT_LEAK');
    expect(leakRes.violations).toContain('AEG_043P_DEWA_LEAK');
    expect(leakRes.violations).toContain('AEG_043P_AGENCY_BRANDING_LEAK');
  });
});
