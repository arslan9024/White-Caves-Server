// server/services/whatsapp/fleet/fleetTruthProbe.fp.test.ts
import { describe, expect, it } from 'vitest';
import {
  evaluateThreeWaySimTruth,
  probeLiveSocketStateWithTimeout,
} from './fleetTruthProbe.fp.js';

describe('fleetTruthProbe.fp', () => {
  it('returns isTrulyReady=true only when disk, DB, and live socket align', () => {
    const res = evaluateThreeWaySimTruth(
      { deviceLinked: true, status: 'READY' },
      { status: 'READY' },
      'CONNECTED',
    );
    expect(res).toEqual({
      isTrulyReady: true,
      driftReason: null,
      recommendedAction: 'NONE',
    });
  });

  it('detects drift when socket is disconnected', () => {
    const res = evaluateThreeWaySimTruth(
      { deviceLinked: true, status: 'READY' },
      { status: 'READY' },
      'OPENING',
    );
    expect(res.isTrulyReady).toBe(false);
    expect(res.recommendedAction).toBe('RECONNECT_SOCKET');
    expect(res.driftReason).toContain('socket=OPENING');
  });

  it('detects drift when socket is connected but disk or DB is not READY', () => {
    const res = evaluateThreeWaySimTruth(
      { deviceLinked: false, status: 'PAIRING' },
      { status: 'READY' },
      'CONNECTED',
    );
    expect(res.isTrulyReady).toBe(false);
    expect(res.recommendedAction).toBe('PROMOTE_READY');
  });

  it('guards hung getState() with a non-blocking timeout', async () => {
    const hung = () => new Promise<string>(() => {});
    const state = await probeLiveSocketStateWithTimeout(hung, 25);
    expect(state).toBeNull();
  });
});
