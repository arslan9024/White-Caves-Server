import { describe, it, expect } from 'vitest';
import {
  computeProbationDailyCap,
  computeProbationHourlyCap,
  computeProbationDynamicDelaySec,
  evaluateFleetPacing,
  resolveSimFleetTier,
  PROBATION_PAUSE_MS,
} from './ninaFleetPacing.fp.js';

describe('ninaFleetPacing.fp', () => {
  it('resolves SIM tiers accurately', () => {
    expect(resolveSimFleetTier('+971505760056')).toBe('PRIMARY_MASTER');
    expect(resolveSimFleetTier('+971563616136')).toBe('PROBATION_2X_STRICT');
    expect(resolveSimFleetTier('+971503869886')).toBe('FLEET_HUNTERS');
  });

  it('blocks cold bulk blasts on PRIMARY_MASTER (+971505760056) and allows HOT/CLOSING', () => {
    const profile = {
      phoneNumber: '+971505760056',
      tier: 'PRIMARY_MASTER' as const,
      probationDay: 1,
      baseDailyCap: 40,
      baseDelaySec: 45,
      sendsToday: 0,
      sendsThisHour: 0,
      consecutiveFailures: 0,
    };

    const coldRes = evaluateFleetPacing(profile, {
      temperature: 'COLD',
      mode: 'COLD_BULK_BLAST',
      inboundCount: 0,
    });
    expect(coldRes.allowed).toBe(false);
    expect(coldRes.reason).toBe('PRIMARY_MASTER_BLOCKS_COLD_BULK');

    const hotRes = evaluateFleetPacing(profile, {
      temperature: 'HOT',
      mode: 'CLOSING',
      inboundCount: 2,
    });
    expect(hotRes.allowed).toBe(true);
  });

  it('enforces PROBATION_2X_STRICT progressive caps, dynamic delay, 45m cooldown, and failure reset', () => {
    expect(computeProbationDailyCap(1, 30)).toBe(6);
    expect(computeProbationDailyCap(3, 30)).toBe(12);
    expect(computeProbationDailyCap(10, 30)).toBe(15); // floor(0.5 * 30) = 15
    expect(computeProbationHourlyCap(6)).toBe(2);
    expect(computeProbationHourlyCap(15)).toBe(3);

    const delay = computeProbationDynamicDelaySec(1, 0, 6, 40, 0);
    // (2.5 + 7/2) * 40 * (1 + 0) + 45 = 6 * 40 + 45 = 285
    expect(delay).toBe(285);

    const profile = {
      phoneNumber: '+971563616136',
      tier: 'PROBATION_2X_STRICT' as const,
      probationDay: 1,
      baseDailyCap: 30,
      baseDelaySec: 40,
      sendsToday: 3,
      sendsThisHour: 1,
      consecutiveFailures: 0,
    };

    const coldBlocked = evaluateFleetPacing(profile, {
      temperature: 'COLD',
      mode: 'DIRECT_HUNTING',
      inboundCount: 0,
    });
    expect(coldBlocked.allowed).toBe(false);
    expect(coldBlocked.reason).toBe('PROBATION_REQUIRES_REPLY_GATED_WARM_HOT');

    const warmAllowed = evaluateFleetPacing(
      profile,
      { temperature: 'WARM', mode: 'REPLY_FOLLOWUP', inboundCount: 1 },
      new Date('2026-12-12T10:00:00+04:00'),
      0.5,
    );
    expect(warmAllowed.allowed).toBe(true);
    expect(warmAllowed.requiresBatchCooldown).toBe(true);
    expect(warmAllowed.batchCooldownMinutes).toBe(45);

    const failedRes = evaluateFleetPacing(
      { ...profile, consecutiveFailures: 2 },
      { temperature: 'HOT', mode: 'REPLY_FOLLOWUP', inboundCount: 2 },
    );
    expect(failedRes.allowed).toBe(false);
    expect(failedRes.resetProbationDay).toBe(true);
    expect(failedRes.pauseDurationMs).toBe(PROBATION_PAUSE_MS);
  });

  it('applies 2.0x strength multiplier on FLEET_HUNTERS within Asia/Dubai hours and escalates qualified replies', () => {
    const profile = {
      phoneNumber: '+971503869886',
      tier: 'FLEET_HUNTERS' as const,
      probationDay: 1,
      baseDailyCap: 20,
      baseDelaySec: 35,
      sendsToday: 0,
      sendsThisHour: 0,
      consecutiveFailures: 0,
    };

    const dubaiDaytime = new Date('2026-12-12T12:00:00+04:00');
    const res = evaluateFleetPacing(
      profile,
      { temperature: 'ICE_COLD', mode: 'DIRECT_HUNTING', inboundCount: 0, isQualifiedReply: true },
      dubaiDaytime,
    );
    expect(res.allowed).toBe(true);
    expect(res.strengthMultiplier).toBe(2.0);
    expect(res.dailyCap).toBe(40);
    expect(res.escalateToPrimaryMaster).toBe(true);
  });
});
