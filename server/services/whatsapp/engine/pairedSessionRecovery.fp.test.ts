import { describe, it, expect } from 'vitest';
import {
  classifyPairedStall,
  isEngineOnline,
  needsPairedReconnect,
  planPairedRecovery,
} from './pairedsessionRecovery.service.js';

describe('pairedsessionRecovery.service', () => {
  it('identifies online accounts', () => {
    expect(isEngineOnline({ isConnected: true, engineStatus: 'DISCONNECTED' })).toBe(true);
    expect(isEngineOnline({ isConnected: false, engineStatus: 'READY' })).toBe(true);
    expect(isEngineOnline({ isConnected: false, engineStatus: 'DISCONNECTED' })).toBe(false);
  });

  it('flags saved sessions that are not online or actively authenticating', () => {
    expect(
      needsPairedReconnect({
        clientId: 'sim-02',
        isConnected: false,
        engineStatus: 'DISCONNECTED',
        sessionDirExists: true,
      })
    ).toBe(true);

    expect(
      needsPairedReconnect({
        clientId: 'sim-02',
        isConnected: false,
        engineStatus: 'AUTHENTICATING',
        sessionDirExists: true,
      })
    ).toBe(false);
  });

  it('classifies handshake vs stalled-after-pair', () => {
    expect(
      classifyPairedStall({
        clientId: 'sim-02',
        isConnected: false,
        engineStatus: 'AUTHENTICATING',
        sessionDirExists: true,
        elapsedSinceAuthMs: 15_000,
      })
    ).toBe('HANDSHAKE_IN_PROGRESS');

    expect(
      classifyPairedStall({
        clientId: 'sim-02',
        isConnected: false,
        engineStatus: 'DISCONNECTED',
        sessionDirExists: true,
      })
    ).toBe('STALLED_AFTER_PAIR');
  });

  it('batches paired recovery up to maxBatchSize', () => {
    const batch = planPairedRecovery(
      [
        { clientId: 'sim-01', isConnected: true, engineStatus: 'READY', sessionDirExists: true },
        { clientId: 'sim-02', isConnected: false, engineStatus: 'DISCONNECTED', sessionDirExists: true },
        { clientId: 'sim-03', isConnected: false, engineStatus: 'OFFLINE', sessionDirExists: true },
        { clientId: 'sim-04', isConnected: false, engineStatus: 'OFFLINE', sessionDirExists: true },
      ],
      2
    );
    expect(batch).toEqual(['sim-02', 'sim-03']);
  });
});
