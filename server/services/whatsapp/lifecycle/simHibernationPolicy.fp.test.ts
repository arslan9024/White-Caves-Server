import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SIM_IDLE_HIBERNATE_MS,
  evaluateSimHibernation,
} from './simHibernationPolicy.fp.js';

describe('evaluateSimHibernation', () => {
  const nowMs = 1_000_000;

  it('never hibernates session-master even when idle past threshold', () => {
    const result = evaluateSimHibernation({
      isMaster: true,
      status: 'READY',
      lastActivityAtMs: nowMs - DEFAULT_SIM_IDLE_HIBERNATE_MS * 5,
      nowMs,
    });
    expect(result.hibernate).toBe(false);
    expect(result.reason).toBe('MASTER_ALWAYS_ACTIVE');
  });

  it('does not hibernate non-READY secondary SIMs', () => {
    const result = evaluateSimHibernation({
      isMaster: false,
      status: 'PAIRING',
      lastActivityAtMs: nowMs - DEFAULT_SIM_IDLE_HIBERNATE_MS * 2,
      nowMs,
    });
    expect(result.hibernate).toBe(false);
    expect(result.reason).toBe('NOT_READY');
  });

  it('hibernates idle READY secondary SIMs past threshold', () => {
    const result = evaluateSimHibernation({
      isMaster: false,
      status: 'READY',
      lastActivityAtMs: nowMs - DEFAULT_SIM_IDLE_HIBERNATE_MS,
      nowMs,
    });
    expect(result.hibernate).toBe(true);
    expect(result.reason).toBe('IDLE_THRESHOLD_EXCEEDED');
  });

  it('keeps recently active secondary SIMs awake', () => {
    const result = evaluateSimHibernation({
      isMaster: false,
      status: 'READY',
      lastActivityAtMs: nowMs - 60_000,
      nowMs,
    });
    expect(result.hibernate).toBe(false);
    expect(result.reason).toBe('RECENTLY_ACTIVE');
  });
});
