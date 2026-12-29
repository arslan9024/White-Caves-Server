import { describe, it, expect } from 'vitest';
import {
  computeNextCooldown,
  evaluateSimDispatch,
  HUNTER_BATCH_COOLDOWN_MS,
  HUNTER_MIN_GAP_MS,
  maskPhoneNumber,
  type SimPacingState,
} from '../services/whatsapp/antiBanPacing.fp';

// 14:00 Asia/Dubai (10:00 UTC) — outside NIGHT_QUIET_HOURS
const DAYTIME_DUBAI = new Date('2026-12-15T10:00:00.000Z');

function makeState(overrides: Partial<SimPacingState> = {}): SimPacingState {
  return {
    phoneDigits: '971521112233',
    phoneNumber: '+971521112233',
    tier: 'HUNTER',
    probationDay: 1,
    nextAvailableAt: null,
    sentThisHour: 0,
    sentToday: 0,
    batchStreakCount: 0,
    consecutiveAckFailures: 0,
    isPaused: false,
    pauseReason: null,
    ...overrides,
  };
}

describe('antiBanPacing.fp', () => {
  it('blocks MASTER (+971505760056) from cold bulk campaign blasts', () => {
    const masterState = makeState({
      phoneDigits: '971505760056',
      phoneNumber: '+971505760056',
      tier: 'MASTER',
    });

    const cold = evaluateSimDispatch(masterState, 'COLD_CAMPAIGN', DAYTIME_DUBAI);
    expect(cold.allowed).toBe(false);
    expect(cold.canSendColdCampaign).toBe(false);
    expect(cold.reason).toBe('MASTER_COLD_CAMPAIGN_BLOCKED');

    const hot = evaluateSimDispatch(masterState, 'HOT_CLOSING', DAYTIME_DUBAI);
    expect(hot.allowed).toBe(true);
  });

  it('enforces PROBATION (+971563616136) Day-1 6/day and 2/hr limits', () => {
    const probationHourlyCap = makeState({
      phoneDigits: '971563616136',
      phoneNumber: '+971563616136',
      tier: 'PROBATION',
      probationDay: 1,
      sentThisHour: 2,
      sentToday: 2,
    });

    const hrBlocked = evaluateSimDispatch(probationHourlyCap, 'WARM_REPLY', DAYTIME_DUBAI);
    expect(hrBlocked.allowed).toBe(false);
    expect(hrBlocked.reason).toBe('PROBATION_HOURLY_CAP_REACHED');

    const probationDailyCap = makeState({
      phoneDigits: '971563616136',
      phoneNumber: '+971563616136',
      tier: 'PROBATION',
      probationDay: 1,
      sentThisHour: 0,
      sentToday: 6,
    });

    const dayBlocked = evaluateSimDispatch(probationDailyCap, 'WARM_REPLY', DAYTIME_DUBAI);
    expect(dayBlocked.allowed).toBe(false);
    expect(dayBlocked.reason).toBe('PROBATION_DAILY_CAP_REACHED');
  });

  it('prevents HUNTER SIM from dispatching to 2 leads within < 120s and triggers 45m cooldown after 5 leads', () => {
    const cooldown = computeNextCooldown('HUNTER', 0, DAYTIME_DUBAI, 42);
    expect(cooldown.cooldownMs).toBeGreaterThanOrEqual(HUNTER_MIN_GAP_MS);
    expect(cooldown.triggeredBatchCooldown).toBe(false);

    const withinMinute = new Date(DAYTIME_DUBAI.getTime() + 59_000);
    const blocked = evaluateSimDispatch(
      makeState({ nextAvailableAt: cooldown.nextAvailableAt }),
      'COLD_CAMPAIGN',
      withinMinute
    );
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toBe('COOLDOWN_ACTIVE');

    // 5th lead triggers 45-minute micro-batch cooldown and resets batchStreakCount
    const fifth = computeNextCooldown('HUNTER', 4, DAYTIME_DUBAI, 42);
    expect(fifth.triggeredBatchCooldown).toBe(true);
    expect(fifth.cooldownMs).toBe(HUNTER_BATCH_COOLDOWN_MS);
    expect(fifth.batchStreakCount).toBe(0);
  });

  it('masks phone numbers per AEG-043-P', () => {
    expect(maskPhoneNumber('+971505760056')).toBe('+97150***0056');
  });
});
