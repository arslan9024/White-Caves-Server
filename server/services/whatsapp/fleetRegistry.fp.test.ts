// ============================================================================
// FILE: server/services/whatsapp/fleetRegistry.fp.test.ts
// AEGIS V6.0 | Unit Tests for Dynamic SIM Identity Binding & Ghost Purge
// ============================================================================
import { describe, it, expect } from 'vitest';
import {
  allocateNextDynamicSimId,
  bindAuthenticatedSessionToSim,
  type FleetRegistryEntry,
} from './fleetRegistry.fp';

describe('fleetRegistry.fp', () => {
  it('binds sim-5 (+971553633595) in-place to READY and purges sim-4 (***0000) ghost', () => {
    const fleetMap = new Map<string, FleetRegistryEntry>([
      [
        'sim-4',
        {
          simId: 'sim-4',
          phone: '***0000',
          msisdn: '0000',
          status: 'DISCONNECTED',
          deviceLinked: false,
        },
      ],
      [
        'sim-5',
        {
          simId: 'sim-5',
          phone: '***3595',
          msisdn: '971553633595',
          status: 'NEEDS_PAIRING',
          deviceLinked: false,
          role: 'OUTREACH',
        },
      ],
    ]);

    const nextMap = bindAuthenticatedSessionToSim(fleetMap, 'sim-5', {
      info: { wid: { user: '971553633595' } },
    });

    expect(nextMap.has('sim-4')).toBe(false);
    expect(nextMap.size).toBe(1);

    const sim5 = nextMap.get('sim-5');
    expect(sim5).toBeDefined();
    expect(sim5?.status).toBe('READY');
    expect(sim5?.deviceLinked).toBe(true);
    expect(sim5?.phone).toBe('***3595');
    expect(sim5?.role).toBe('OUTREACH');
    expect(typeof sim5?.connectedAt).toBe('string');
    expect(typeof sim5?.lastEventAt).toBe('number');
  });

  it('allocates next dynamic SIM ID cleanly without colliding with active auth folders', () => {
    const fleetMap = new Map<string, FleetRegistryEntry>([
      ['sim-0', { simId: 'sim-0', phone: '***1111', status: 'READY', deviceLinked: true }],
      ['sim-3', { simId: 'sim-3', phone: '***2222', status: 'READY', deviceLinked: true }],
    ]);

    expect(allocateNextDynamicSimId(fleetMap)).toBe('sim-4');
    expect(allocateNextDynamicSimId(fleetMap, ['sim-4', 'sim-5'])).toBe('sim-6');
  });
});
