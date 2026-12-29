// ============================================================================
// FILE: server/services/whatsapp/fleetRegistry.fp.test.ts
// AEGIS V6.0 | Unit Tests for Dynamic phoneDigits Identity Binding & Ghost Purge
// ============================================================================
import { describe, it, expect } from 'vitest';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';
import {
  bindAuthenticatedSessionToSim,
  resolveRegistrySlotIndex,
  sortFleetRegistryEntries,
  type FleetRegistryEntry,
} from './fleetRegistry.fp';

describe('fleetRegistry.fp', () => {
  it('binds 971553633595 in-place to READY and purges ghost ***0000 entry', () => {
    const fleetMap = new Map<string, FleetRegistryEntry>([
      [
        '0000000000',
        {
          phoneDigits: '0000000000',
          phone: '***0000',
          msisdn: '0000',
          status: 'DISCONNECTED',
          deviceLinked: false,
        },
      ],
      [
        '971553633595',
        {
          phoneDigits: '971553633595',
          phone: '***3595',
          msisdn: '971553633595',
          status: 'NEEDS_PAIRING',
          deviceLinked: false,
          role: 'OUTREACH',
        },
      ],
    ]);

    const nextMap = bindAuthenticatedSessionToSim(fleetMap, '971553633595', {
      info: { wid: { user: '971553633595' } },
    });

    expect(nextMap.has('0000000000')).toBe(false);
    expect(nextMap.size).toBe(1);

    const bound = nextMap.get('971553633595');
    expect(bound).toBeDefined();
    expect(bound?.status).toBe('READY');
    expect(bound?.deviceLinked).toBe(true);
    expect(bound?.phone).toBe('***3595');
    expect(bound?.role).toBe('OUTREACH');
    expect(typeof bound?.connectedAt).toBe('string');
    expect(typeof bound?.lastEventAt).toBe('number');
  });

  it('orders Master first then phoneDigits ascending and resolves slot index via findIndex(phoneDigits)', () => {
    const fleetMap = new Map<string, FleetRegistryEntry>([
      ['971563616136', { phoneDigits: '971563616136', phone: '***6136', status: 'READY', deviceLinked: true }],
      [FLEET_MASTER_PHONE_DIGITS, { phoneDigits: FLEET_MASTER_PHONE_DIGITS, phone: '***0056', role: 'MASTER', status: 'READY', deviceLinked: true }],
      ['971505110636', { phoneDigits: '971505110636', phone: '***0636', status: 'READY', deviceLinked: true }],
    ]);

    const ordered = sortFleetRegistryEntries(fleetMap);
    expect(ordered.map((e) => e.phoneDigits)).toEqual([
      FLEET_MASTER_PHONE_DIGITS,
      '971505110636',
      '971563616136',
    ]);
    expect(resolveRegistrySlotIndex(fleetMap, FLEET_MASTER_PHONE_DIGITS)).toBe(0);
    expect(resolveRegistrySlotIndex(fleetMap, '971505110636')).toBe(1);
    expect(resolveRegistrySlotIndex(fleetMap, '971563616136')).toBe(2);
  });
});
