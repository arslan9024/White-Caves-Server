import { describe, expect, it } from 'vitest';
import {
  evaluateSimWakeRotation,
  HUNTER_SYNC_INTERVAL_MS,
  HUNTER_SYNC_WINDOW_MS,
} from './simWakeRotation.fp.js';

describe('evaluateSimWakeRotation', () => {
  const now = 1_700_000_000_000;

  it('always keeps Primary Master awake', () => {
    const res = evaluateSimWakeRotation({
      phoneDigits: '971505760056',
      isMaster: true,
      hasQueuedOutbound: false,
      isDispatching: false,
      lastSyncAtMs: now,
      syncStartedAtMs: null,
      nowMs: now,
    });
    expect(res.shouldBeAwake).toBe(true);
    expect(res.status).toBe('AWAKE_MASTER');
  });

  it('wakes Hunter SIM when dispatching or outbound queued', () => {
    const res = evaluateSimWakeRotation({
      phoneDigits: '971553633595',
      isMaster: false,
      hasQueuedOutbound: true,
      isDispatching: false,
      lastSyncAtMs: now - 1000,
      syncStartedAtMs: null,
      nowMs: now,
    });
    expect(res.shouldBeAwake).toBe(true);
    expect(res.status).toBe('AWAKE_DISPATCH');
  });

  it('keeps Hunter SIM awake during 2-minute sync window', () => {
    const res = evaluateSimWakeRotation({
      phoneDigits: '971553633595',
      isMaster: false,
      hasQueuedOutbound: false,
      isDispatching: false,
      lastSyncAtMs: now - 5_000,
      syncStartedAtMs: now - (HUNTER_SYNC_WINDOW_MS - 10_000),
      nowMs: now,
    });
    expect(res.shouldBeAwake).toBe(true);
    expect(res.status).toBe('AWAKE_SYNC_WINDOW');
  });

  it('wakes Hunter SIM when 30-minute sync interval elapses', () => {
    const res = evaluateSimWakeRotation({
      phoneDigits: '971553633595',
      isMaster: false,
      hasQueuedOutbound: false,
      isDispatching: false,
      lastSyncAtMs: now - HUNTER_SYNC_INTERVAL_MS,
      syncStartedAtMs: null,
      nowMs: now,
    });
    expect(res.shouldBeAwake).toBe(true);
    expect(res.status).toBe('AWAKE_SYNC_WINDOW');
  });

  it('sleeps idle Hunter SIM between sync and dispatch windows', () => {
    const res = evaluateSimWakeRotation({
      phoneDigits: '971553633595',
      isMaster: false,
      hasQueuedOutbound: false,
      isDispatching: false,
      lastSyncAtMs: now - 5 * 60 * 1000,
      syncStartedAtMs: null,
      nowMs: now,
    });
    expect(res.shouldBeAwake).toBe(false);
    expect(res.status).toBe('SLEEP_IDLE');
  });
});
