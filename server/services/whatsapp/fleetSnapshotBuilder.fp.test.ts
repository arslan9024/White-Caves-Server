import { describe, expect, it } from 'vitest';
import { buildFleetSnapshot } from './fleetSnapshotBuilder.fp.js';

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
          simId: '971505760056',
          sessionId: 'session-master',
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
    expect(review?.approvalStatus).toBe('UNDER_REVIEW');
    expect(review?.status).toBe('UNDER_REVIEW');

    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain('971505760056');
    expect(serialized).not.toContain('505760056');
    expect(serialized).not.toContain('971501234567');
    expect(serialized).not.toContain('0501234567');
    expect(serialized).not.toContain('971563616136');
    expect(serialized).not.toContain('phoneE164');
    expect(snapshot.sims[0]?.role).toBe('MASTER');
  });
});
