import { describe, expect, it } from 'vitest';
import {
  computeFleetTelemetry,
  isGhostSimEntry,
  reconcileFleetRegistry,
  type FleetSimEntity,
} from './fleetState.fp.js';

describe('fleetState.fp', () => {
  it('purges ***0000 ghost rows and never emits orphan rows for unmatched sessions', () => {
    const initial = new Map<string, FleetSimEntity>([
      [
        '***0000',
        {
          id: '***0000',
          slotIndex: 0,
          label: 'Ghost',
          role: 'HUNTER',
          phoneMasked: '***0000',
          phoneHash: '',
          status: 'DISCONNECTED',
          deviceLinked: false,
          dailySent: 0,
          dailyCap: 40,
          vaultShards: '0/0',
          connectedAt: null,
          lastHeartbeatAt: 1000,
        },
      ],
    ]);

    const result = reconcileFleetRegistry(
      initial,
      [
        {
          sessionId: 'sess-unmatched',
          phoneE164: '+971500000000',
          status: 'READY',
        },
      ],
      [
        {
          id: '***0056',
          slotIndex: 1,
          label: 'Master 0056',
          role: 'MASTER',
          phoneMasked: '***0056',
          status: 'DISCONNECTED',
        },
      ],
      2000,
    );

    expect(result.purgedGhostIds).toContain('***0000');
    expect(result.sims).toHaveLength(1);
    expect(result.sims[0].id).toBe('***0056');
    expect(isGhostSimEntry('***0000')).toBe(true);
  });

  it('merges live sessions into target SIM by E.164 suffix and computes telemetry', () => {
    const result = reconcileFleetRegistry(
      new Map(),
      [
        {
          sessionId: 'sess-1',
          phoneE164: '+971505760056',
          status: 'READY',
          connectedAt: 5000,
        },
      ],
      [
        {
          id: '***0056',
          slotIndex: 1,
          label: 'Master 0056',
          role: 'MASTER',
          phoneMasked: '***0056',
          status: 'NEEDS_PAIRING',
        },
        {
          id: '***9886',
          slotIndex: 2,
          label: 'Hunter 9886',
          role: 'HUNTER',
          phoneMasked: '***9886',
          status: 'READY',
          deviceLinked: true,
        },
      ],
      6000,
    );

    expect(result.sims).toHaveLength(2);
    expect(result.sims[0].status).toBe('READY');
    expect(result.sims[0].deviceLinked).toBe(true);
    expect(result.sims[0].connectedAt).toBe(5000);

    const telemetry = computeFleetTelemetry(result.sims);
    expect(telemetry).toEqual({
      totalConfigured: 2,
      totalConnected: 2,
      totalDispatching: 2,
      activeCapacityPct: 100,
    });
  });
});
