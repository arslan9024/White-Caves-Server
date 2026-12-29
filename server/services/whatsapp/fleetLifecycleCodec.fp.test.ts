// server/services/whatsapp/fleetLifecycleCodec.fp.test.ts
import { describe, it, expect } from 'vitest';
import {
  buildFleetLifecycleEvent,
  isFleetStateReady,
  mapPairingStageToFleetState,
  mapPoolStatusToFleetState,
} from './fleetLifecycleCodec.fp.js';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';

describe('fleetLifecycleCodec.fp', () => {
  it('maps pairing stages to canonical FleetLifecycleState', () => {
    expect(mapPairingStageToFleetState('CLEANING_LOCKS')).toBe('PAIRING');
    expect(mapPairingStageToFleetState('LAUNCHING_BROWSER')).toBe('PAIRING');
    expect(mapPairingStageToFleetState('QR_READY')).toBe('PAIRING');
    expect(mapPairingStageToFleetState('CODE_READY')).toBe('PAIRING');
    expect(mapPairingStageToFleetState('AUTHENTICATED_SYNCING')).toBe('AUTHENTICATED_SYNCING');
    expect(mapPairingStageToFleetState('CONNECTED')).toBe('CONNECTED');
    expect(mapPairingStageToFleetState('READY')).toBe('READY');
    expect(mapPairingStageToFleetState('ERROR')).toBe('ERROR');
    expect(mapPairingStageToFleetState('UNKNOWN')).toBe('DISCONNECTED');
  });

  it('maintains exact state parity between pairing-status and pool health', () => {
    expect(mapPairingStageToFleetState('CONNECTED')).toBe(mapPoolStatusToFleetState('CONNECTED'));
    expect(mapPairingStageToFleetState('READY')).toBe(mapPoolStatusToFleetState('READY'));
    expect(mapPairingStageToFleetState('ERROR')).toBe(mapPoolStatusToFleetState('ERROR'));
    expect(mapPairingStageToFleetState('AUTHENTICATED_SYNCING')).toBe(
      mapPoolStatusToFleetState('AUTHENTICATED_SYNCING'),
    );
    expect(isFleetStateReady(mapPairingStageToFleetState('READY'))).toBe(true);
    expect(isFleetStateReady(mapPoolStatusToFleetState('READY'))).toBe(true);
    expect(isFleetStateReady(mapPoolStatusToFleetState('RECOVERING'))).toBe(false);
  });

  it('masks E.164 phone numbers per AEG-043-P in lifecycle events', () => {
    const evt = buildFleetLifecycleEvent(
      FLEET_MASTER_PHONE_DIGITS,
      'RECOVERING',
      'ERROR',
      '971501230056',
      'Pool connect failed',
      '2026-12-26T12:00:00.000Z',
    );
    expect(evt.phoneDigits).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(evt.state).toBe('RECOVERING');
    expect(evt.maskedMsisdn).toBe('***0056');
    expect(evt.maskedMsisdn).not.toContain('97150');
    expect(evt.error).toBe('Pool connect failed');
  });
});
