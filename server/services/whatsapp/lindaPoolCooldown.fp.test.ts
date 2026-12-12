import { describe, expect, it } from 'vitest';
import {
  clearSimErrorCooldown,
  isSimInCooldown,
  markSimErrorCooldown,
  selectBestConnectedEngine,
} from './lindaPoolCooldown.fp.js';
import type { PoolAccountConfig } from './lindaPoolAccountsConfig.js';
import type { WhatsAppEngine } from './WhatsAppEngine.js';

function makeAccount(clientId: string, phoneNumber: string): PoolAccountConfig {
  return { clientId, phoneNumber } as PoolAccountConfig;
}

function makeEngine(connected: boolean): WhatsAppEngine {
  return { isConnected: () => connected } as unknown as WhatsAppEngine;
}

describe('lindaPoolCooldown.fp', () => {
  it('tracks, expires, and clears SIM error cooldowns', () => {
    const map = new Map<string, number>();
    const phone = '+971 50 111 2233';

    expect(isSimInCooldown(map, phone, 1000)).toBe(false);

    markSimErrorCooldown(map, phone, 5000);
    expect(isSimInCooldown(map, phone, Date.now() - 1000)).toBe(true);

    // Expired cooldown is automatically cleaned up
    expect(isSimInCooldown(map, phone, Date.now() + 10_000)).toBe(false);
    expect(map.size).toBe(0);

    markSimErrorCooldown(map, phone, 5000);
    clearSimErrorCooldown(map, phone);
    expect(map.size).toBe(0);
  });

  it('prefers preferredAccount, then primaryAccount, then other connected non-cooldown accounts', () => {
    const primary = makeAccount('primary', '+971500000001');
    const secondary = makeAccount('secondary', '+971500000002');
    const accounts = [primary, secondary];
    const engines = new Map<string, WhatsAppEngine>([
      ['primary', makeEngine(true)],
      ['secondary', makeEngine(true)],
    ]);
    const cooldownMap = new Map<string, number>();

    const hitPreferred = selectBestConnectedEngine({
      accounts,
      primaryAccount: primary,
      preferredAccount: 'secondary',
      findAccount: (id) => accounts.find((a) => a.clientId === id),
      getEngine: (acc) => engines.get(acc.clientId)!,
      cooldownMap,
      nowMs: 1000,
    });
    expect(hitPreferred?.account.clientId).toBe('secondary');

    // Put primary in cooldown; should pick secondary
    cooldownMap.set('971500000001', 50_000);
    const hitFallbackNonCooldown = selectBestConnectedEngine({
      accounts,
      primaryAccount: primary,
      findAccount: (id) => accounts.find((a) => a.clientId === id),
      getEngine: (acc) => engines.get(acc.clientId)!,
      cooldownMap,
      nowMs: 1000,
    });
    expect(hitFallbackNonCooldown?.account.clientId).toBe('secondary');
  });

  it('falls back to any connected engine when all connected SIMs are in cooldown, or null if none connected', () => {
    const primary = makeAccount('primary', '+971500000001');
    const secondary = makeAccount('secondary', '+971500000002');
    const accounts = [primary, secondary];
    const cooldownMap = new Map<string, number>([
      ['971500000001', 50_000],
      ['971500000002', 50_000],
    ]);

    const connectedFallback = selectBestConnectedEngine({
      accounts,
      primaryAccount: primary,
      findAccount: () => undefined,
      getEngine: (acc) => makeEngine(acc.clientId === 'secondary'),
      cooldownMap,
      nowMs: 1000,
    });
    expect(connectedFallback?.account.clientId).toBe('secondary');

    const noneConnected = selectBestConnectedEngine({
      accounts,
      primaryAccount: primary,
      findAccount: () => undefined,
      getEngine: () => makeEngine(false),
      cooldownMap,
      nowMs: 1000,
    });
    expect(noneConnected).toBeNull();
  });
});
