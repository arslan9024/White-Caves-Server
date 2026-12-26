import { describe, expect, it } from 'vitest';
import { buildFleetSnapshot } from './fleetSnapshotBuilder.fp.js';
import { FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from './fleet.constants.js';

describe('fleetSnapshotBuilder.fp (AEG-043-P)', () => {
  it('deduplicates by canonical E.164, masks MSISDNs to ***XXXX, assigns sim-0..N, and sorts master-first', () => {
    const snapshot = buildFleetSnapshot({
      seq: 7,
      generatedAt: '2026-12-17T00:00:00.000Z',
      sources: [
        {
          simId: '0501234567',
          phoneNumber: '0501234567',
          label: 'Secondary A (stale)',
          status: 'DISCONNECTED',
        },
        {
          simId: '+971501234567',
          phoneNumber: '+971501234567',
          label: 'Secondary A (live)',
          roleTier: 'SERVANT',
          approvalStatus: 'APPROVED',
          status: 'READY',
        },
        {
          simId: FLEET_MASTER_PHONE_DIGITS,
          sessionId: FLEET_MASTER_SESSION_ID,
          phoneNumber: '+971505760056',
          label: 'Primary Master',
          role: 'MASTER',
          status: 'READY',
        },
        {
          simIndex: 11,
          simId: 'sim-11',
          phoneNumber: '+971563616136',
          label: 'Isolated Line',
          status: 'READY',
        },
      ],
    });

    expect(snapshot.seq).toBe(7);
    expect(snapshot.totalSims).toBe(3);

    expect(snapshot.master?.simIndex).toBe(0);
    expect(snapshot.master?.simId).toBe('sim-0');
    expect(snapshot.master?.sessionId).toBe('session-sim-0');
    expect(snapshot.master?.maskedMsisdn).toBe('***0056');
    expect(snapshot.master?.displayPhone).toBe('***0056');
    expect(snapshot.master?.role).toBe('MASTER');
    expect(snapshot.master?.roleTier).toBe('SOVEREIGN_MASTER');
    expect(snapshot.master?.approvalStatus).toBe('APPROVED');
    expect(snapshot.master).not.toHaveProperty('phoneE164');

    expect(snapshot.secondaries).toHaveLength(2);
    const servant = snapshot.secondaries.find((s) => s.maskedMsisdn === '***4567');
    expect(servant?.simIndex).toBe(1);
    expect(servant?.simId).toBe('sim-1');
    expect(servant?.sessionId).toBe('session-sim-1');
    expect(servant?.displayPhone).toBe('***4567');
    expect(servant?.roleTier).toBe('SERVANT');
    expect(servant?.approvalStatus).toBe('APPROVED');
    expect(servant?.status).toBe('READY');
    expect(servant).not.toHaveProperty('phoneE164');

    const review = snapshot.secondaries.find((s) => s.maskedMsisdn === '***6136');
    expect(review?.simIndex).toBe(11);
    expect(review?.simId).toBe('sim-11');
    expect(review?.approvalStatus).toBe('PENDING');
    expect(review?.status).toBe('READY');

    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain(FLEET_MASTER_PHONE_DIGITS);
    expect(serialized).not.toContain('505760056');
    expect(serialized).not.toContain('971501234567');
    expect(serialized).not.toContain('0501234567');
    expect(serialized).not.toContain('971563616136');
    expect(serialized).not.toContain('phoneE164');
    expect(snapshot.sims[0]?.role).toBe('MASTER');
  });

  it('includes retryAfterSeconds and cooldownUntilMs for RATE_LIMITED and COOLDOWN SIMs', () => {
    const generatedAt = '2026-12-21T08:00:00.000Z';
    const nowMs = Date.parse(generatedAt);
    const snapshot = buildFleetSnapshot({
      seq: 12,
      generatedAt,
      sources: [
        {
          simIndex: 1,
          phoneNumber: '+971501112233',
          status: 'RATE_LIMITED',
          retryAfterSeconds: 185,
        },
        {
          simIndex: 2,
          phoneNumber: '+971501112244',
          status: 'COOLDOWN',
          cooldownUntil: new Date(nowMs + 90_000).toISOString(),
        },
      ],
    });

    const sim1 = snapshot.sims.find((s) => s.simIndex === 1);
    expect(sim1?.status).toBe('RATE_LIMITED');
    expect(sim1?.retryAfterSeconds).toBe(185);
    expect(sim1?.cooldownUntilMs).toBe(nowMs + 185_000);
    expect(sim1?.cooldownUntil).toBe(new Date(nowMs + 185_000).toISOString());

    const sim2 = snapshot.sims.find((s) => s.simIndex === 2);
    expect(sim2?.status).toBe('RATE_LIMITED');
    expect(sim2?.retryAfterSeconds).toBe(90);
    expect(sim2?.cooldownUntilMs).toBe(nowMs + 90_000);
  });

  it('preserves monotonic seq and normalizes all lifecycle stages including OFFLINE', () => {
    const stages = [
      'NEEDS_PAIRING',
      'INITIALIZING',
      'PAIRING',
      'AUTHENTICATED',
      'SYNCING',
      'READY',
      'RATE_LIMITED',
      'OFFLINE',
    ] as const;

    const seqs = stages.map((status, idx) => {
      const snap = buildFleetSnapshot({
        seq: idx + 1,
        generatedAt: '2026-12-21T08:00:00.000Z',
        sources: [{ simIndex: 1, phoneNumber: '+971501112233', status }],
      });
      expect(snap.sims[0]?.status).toBe(status);
      if (status === 'OFFLINE') {
        expect(snap.disconnectedCount).toBe(1);
      }
      return snap.seq;
    });

    expect(seqs).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});
