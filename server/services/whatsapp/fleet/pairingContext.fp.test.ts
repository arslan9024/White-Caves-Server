// ============================================================================
// FILE: White-Caves-Server/server/services/whatsapp/fleet/pairingContext.fp.test.ts
// AEGIS V6.0 | Unit tests for pairingContext.fp.ts
// ============================================================================

import { describe, it, expect } from 'vitest';
import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';
import {
  buildPairingContextSnapshot,
  computeHeartbeatAgeMs,
  resolveRecommendedPairingView,
} from './pairingContext.fp.js';

describe('pairingContext.fp', () => {
  it('computes heartbeatAgeMs accurately', () => {
    const now = 1_700_000_060_000;
    const iso = new Date(1_700_000_000_000).toISOString();
    expect(computeHeartbeatAgeMs(iso, now)).toBe(60_000);
    expect(computeHeartbeatAgeMs(null, now)).toBeNull();
  });

  it('resolves ONBOARDING when NEEDS_PAIRING, LOGGED_OUT, or !sessionExists', () => {
    expect(resolveRecommendedPairingView('NEEDS_PAIRING', true, 1000)).toBe('ONBOARDING');
    expect(resolveRecommendedPairingView('LOGGED_OUT', true, 1000)).toBe('ONBOARDING');
    expect(resolveRecommendedPairingView('READY', false, 1000)).toBe('ONBOARDING');
  });

  it('resolves RECOVERY when DISCONNECTED, TIMEOUT, or stale heartbeat (>60s)', () => {
    expect(resolveRecommendedPairingView('DISCONNECTED', true, 1000)).toBe('RECOVERY');
    expect(resolveRecommendedPairingView('TIMEOUT', true, 1000)).toBe('RECOVERY');
    expect(resolveRecommendedPairingView('READY', true, 65_000)).toBe('RECOVERY');
  });

  it('resolves HEALTH when READY/UNDER_REVIEW/COOLDOWN with fresh heartbeat', () => {
    expect(resolveRecommendedPairingView('READY', true, 15_000)).toBe('HEALTH');
    expect(resolveRecommendedPairingView('UNDER_REVIEW', true, 15_000)).toBe('HEALTH');
    expect(resolveRecommendedPairingView('COOLDOWN', true, 15_000)).toBe('HEALTH');
  });

  it('builds full diagnostic snapshot', () => {
    const now = 1_700_000_010_000;
    const snap = buildPairingContextSnapshot(
      {
        phoneDigits: FLEET_MASTER_PHONE_DIGITS,
        phoneMasked: '***0056',
        status: 'READY',
        lastHeartbeatAt: new Date(1_700_000_000_000).toISOString(),
        sessionExists: true,
        activeStage: null,
      },
      now,
    );
    expect(snap.heartbeatAgeMs).toBe(10_000);
    expect(snap.recommendedView).toBe('HEALTH');
  });
});
