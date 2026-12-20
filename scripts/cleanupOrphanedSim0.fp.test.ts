import { describe, expect, it } from 'vitest';
import {
  isInvalidSessionId,
  isOrphanedAuthDirName,
  isOrphanedSessionRecord,
  isProtectedPhone,
  maskPhone,
} from './cleanupOrphanedSim0.fp.js';

describe('cleanupOrphanedSim0.fp', () => {
  it('masks MSISDNs to last 4 digits only (AEG-043-P)', () => {
    expect(maskPhone('+971501230056')).toBe('***0056');
    expect(maskPhone(null)).toBe('***NONE');
    expect(maskPhone('12')).toBe('***INVALID');
  });

  it('flags only explicitly invalid session IDs and never sim-0 or sim-01..sim-99', () => {
    expect(isInvalidSessionId('undefined')).toBe(true);
    expect(isInvalidSessionId('null')).toBe(true);
    expect(isInvalidSessionId('')).toBe(true);

    expect(isInvalidSessionId('sim-0')).toBe(false);
    expect(isInvalidSessionId('sim-01')).toBe(false);
    expect(isInvalidSessionId('sim-01-master')).toBe(false);
    expect(isInvalidSessionId('sim-09-hunter')).toBe(false);
    expect(isInvalidSessionId('sim-12')).toBe(false);
  });

  it('never flags protected phones (***0056 and ***6136)', () => {
    expect(isProtectedPhone('+971501230056')).toBe(true);
    expect(isProtectedPhone('+971501236136')).toBe(true);
    expect(isProtectedPhone('+971501239999')).toBe(false);

    expect(
      isOrphanedSessionRecord({
        id: '1',
        simId: 'undefined',
        sessionId: 'undefined',
        state: 'DISCONNECTED',
        authDirPath: '.wwebjs_auth/session-undefined',
        sim: { simId: 'sim-0', phoneE164: '+971501230056' },
      }),
    ).toBe(false);
  });

  it('never flags valid masked sessions (***6136, ***0056, sim-0) even when sim relation is null', () => {
    expect(
      isOrphanedSessionRecord({
        id: '2',
        simId: '***6136',
        sessionId: '***6136',
        state: 'READY',
        authDirPath: '.wwebjs_auth/session-6136',
        sim: null,
      }),
    ).toBe(false);

    expect(
      isOrphanedSessionRecord({
        id: '3',
        simId: 'sim-0',
        sessionId: 'sim-0',
        state: 'INITIALIZING',
        authDirPath: '.wwebjs_auth/session-sim-0',
        sim: null,
      }),
    ).toBe(false);

    expect(
      isOrphanedSessionRecord({
        id: '4',
        simId: 'undefined',
        sessionId: 'undefined',
        state: 'INITIALIZING',
        authDirPath: '.wwebjs_auth/session-undefined',
        sim: null,
      }),
    ).toBe(true);
  });

  it('only flags orphaned auth dir names and respects protected session IDs', () => {
    const protectedIds = new Set(['sim-0', 'undefined']);
    expect(isOrphanedAuthDirName('session-sim-0', protectedIds)).toBe(false);
    expect(isOrphanedAuthDirName('session-undefined', protectedIds)).toBe(false);
    expect(isOrphanedAuthDirName('session-undefined', new Set())).toBe(true);
    expect(isOrphanedAuthDirName('session-sim-01-master', new Set())).toBe(false);
  });
});
