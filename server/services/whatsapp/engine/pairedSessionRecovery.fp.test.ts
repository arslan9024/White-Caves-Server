import { describe, it, expect } from 'vitest';
import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';
import {
  classifyPairedStall,
  isEngineOnline,
  needsPairedReconnect,
  planPairedRecovery,
} from './pairedSessionRecovery.fp.js';

describe('pairedSessionRecovery.fp', () => {
  it('identifies online accounts', () => {
    expect(isEngineOnline({ isConnected: true, engineStatus: 'DISCONNECTED' })).toBe(true);
    expect(isEngineOnline({ isConnected: false, engineStatus: 'READY' })).toBe(true);
    expect(isEngineOnline({ isConnected: false, engineStatus: 'DISCONNECTED' })).toBe(false);
  });

  it('flags saved sessions that are not online or actively authenticating', () => {
    expect(
      needsPairedReconnect({
        clientId: '971505110636',
        isConnected: false,
        engineStatus: 'DISCONNECTED',
        sessionDirExists: true,
      })
    ).toBe(true);

    expect(
      needsPairedReconnect({
        clientId: '971505110636',
        isConnected: false,
        engineStatus: 'AUTHENTICATING',
        sessionDirExists: true,
      })
    ).toBe(false);
  });

  it('classifies handshake vs stalled-after-pair', () => {
    expect(
      classifyPairedStall({
        clientId: '971505110636',
        isConnected: false,
        engineStatus: 'AUTHENTICATING',
        sessionDirExists: true,
        elapsedSinceAuthMs: 15_000,
      })
    ).toBe('HANDSHAKE_IN_PROGRESS');

    expect(
      classifyPairedStall({
        clientId: '971505110636',
        isConnected: false,
        engineStatus: 'DISCONNECTED',
        sessionDirExists: true,
      })
    ).toBe('STALLED_AFTER_PAIR');
  });

  it('batches paired recovery up to maxBatchSize', () => {
    const batch = planPairedRecovery(
      [
        { clientId: FLEET_MASTER_PHONE_DIGITS, isConnected: true, engineStatus: 'READY', sessionDirExists: true },
        { clientId: '971505110636', isConnected: false, engineStatus: 'DISCONNECTED', sessionDirExists: true },
        { clientId: '971563616136', isConnected: false, engineStatus: 'OFFLINE', sessionDirExists: true },
        { clientId: '971589969886', isConnected: false, engineStatus: 'OFFLINE', sessionDirExists: true },
      ],
      2
    );
    expect(batch).toEqual(['971505110636', '971563616136']);
  });
});
