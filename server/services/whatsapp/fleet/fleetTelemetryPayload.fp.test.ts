import { describe, expect, it } from 'vitest';
import {
import { FLEET_MASTER_DISK_SESSION_ID } from '../fleet.constants.js';
  buildFleetHealthSnapshot,
  buildSessionRecoveryEvent,
  isNewerPairingGeneration,
  isSimUnderReview,
  maskPhoneLast4,
} from './fleetTelemetryPayload.fp.js';

describe('fleetTelemetryPayload.fp (AEG-043-P)', () => {
  it('masks phone numbers and JIDs to ***XXXX format', () => {
    expect(maskPhoneLast4('+971505760056')).toBe('***0056');
    expect(maskPhoneLast4('971563616136@c.us')).toBe('***6136');
  });

  it('does not force UNDER_REVIEW lock on SIM ***6136', () => {
    expect(isSimUnderReview('+971563616136')).toBe(false);
    expect(isSimUnderReview('***6136')).toBe(false);
    expect(isSimUnderReview('+971505760056')).toBe(false);

    const snapshot = buildFleetHealthSnapshot(
      [
        {
          simId: '+971563616136',
          maskedPhone: '+971563616136',
          status: 'READY',
          cooldownUntil: null,
          dailyOutboundCount: 5,
          consecutiveErrors: 0,
          healthScore: 100,
          vault: { lastSnapshotAt: null, generationCount: 3, checksumValid: true },
        },
      ],
      1
    );
    expect(snapshot.sims[0].status).toBe('READY');
    expect(snapshot.sims[0].maskedPhone).toBe('***6136');
    expect(snapshot.sims[0].simId).toBe('***6136');
  });

  it('builds masked recovery events and enforces monotonic pairingGeneration', () => {
    const ev = buildSessionRecoveryEvent({
      simId: FLEET_MASTER_DISK_SESSION_ID,
      tier: 'VAULT_RESTORE_GEN1',
      pairingGeneration: 4,
    });
    expect(ev.simId).toBe('***0056');
    expect(ev.maskedPhone).toBe('***0056');
    expect(isNewerPairingGeneration(4, 3)).toBe(true);
    expect(isNewerPairingGeneration(3, 4)).toBe(false);
  });
});
