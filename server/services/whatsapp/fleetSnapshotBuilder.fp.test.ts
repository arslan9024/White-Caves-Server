import { describe, expect, it } from 'vitest';
import { buildFleetSnapshot } from './fleetSnapshotBuilder.fp.js';

describe('fleetSnapshotBuilder.fp', () => {
  it('deduplicates by canonical E.164 and sorts master-first', () => {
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
      ],
    });

    expect(snapshot.seq).toBe(7);
    expect(snapshot.totalSims).toBe(2);
    expect(snapshot.master?.phoneE164).toBe('+971505760056');
    expect(snapshot.master?.role).toBe('MASTER');
    expect(snapshot.secondaries).toHaveLength(1);
    expect(snapshot.secondaries[0]?.phoneE164).toBe('+971501234567');
    expect(snapshot.secondaries[0]?.status).toBe('READY');
    expect(snapshot.sims[0]?.role).toBe('MASTER');
  });
});
