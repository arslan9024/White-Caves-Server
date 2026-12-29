import { describe, expect, it } from 'vitest';
import { FLEET_MASTER_PHONE_DIGITS } from '../server/services/whatsapp/fleet.constants.js';
import {
  collectProtectedSessionIds,
  isInvalidSessionId,
  isOrphanedAuthDirName,
  isOrphanedSessionRecord,
  isProtectedPhone,
  maskPhone,
} from './cleanupOrphanedSessions.fp.js';

describe('cleanupOrphanedSessions.fp', () => {
  it('masks MSISDNs to last 4 digits only (AEG-043-P)', () => {
    expect(maskPhone('+971501230056')).toBe('***0056');
    expect(maskPhone(null)).toBe('***NONE');
    expect(maskPhone('12')).toBe('***INVALID');
  });

  it('flags only explicitly invalid session IDs and preserves canonical phoneDigits sessions', () => {
    expect(isInvalidSessionId('undefined')).toBe(true);
    expect(isInvalidSessionId('null')).toBe(true);
    expect(isInvalidSessionId('')).toBe(true);

    expect(isInvalidSessionId(FLEET_MASTER_PHONE_DIGITS)).toBe(false);
    expect(isInvalidSessionId(`session-${FLEET_MASTER_PHONE_DIGITS}`)).toBe(false);
    expect(isInvalidSessionId('session-971503869886')).toBe(false);
    expect(isInvalidSessionId('linda-outreach-control')).toBe(false);
  });

  it('never flags protected phones (Master ***0056, ***6136) or linda-outreach-control', () => {
    expect(isProtectedPhone(`+${FLEET_MASTER_PHONE_DIGITS}`)).toBe(true);
    expect(isProtectedPhone('+971501236136')).toBe(true);
    expect(isProtectedPhone('+971501239999')).toBe(false);

    expect(
      isOrphanedSessionRecord({
        id: '1',
        phoneDigits: 'undefined',
        sessionId: 'undefined',
        state: 'DISCONNECTED',
        authDirPath: '.wwebjs_auth/session-undefined',
        sim: { phoneDigits: FLEET_MASTER_PHONE_DIGITS, phoneE164: `+${FLEET_MASTER_PHONE_DIGITS}` },
      }),
    ).toBe(false);

    expect(
      isOrphanedSessionRecord({
        id: 'control-1',
        phoneDigits: null,
        sessionId: 'linda-outreach-control',
        state: 'READY',
        authDirPath: 'control',
        sim: null,
      }),
    ).toBe(false);
  });

  it('preserves valid phoneDigits and UNDER_REVIEW policies even when sim relation is null', () => {
    expect(
      isOrphanedSessionRecord({
        id: '2',
        phoneDigits: '971563616136',
        sessionId: 'session-971563616136',
        state: 'READY',
        authDirPath: '.wwebjs_auth/session-971563616136',
        sim: null,
      }),
    ).toBe(false);

    expect(
      isOrphanedSessionRecord({
        id: '3',
        phoneDigits: FLEET_MASTER_PHONE_DIGITS,
        sessionId: `session-${FLEET_MASTER_PHONE_DIGITS}`,
        state: 'INITIALIZING',
        authDirPath: `.wwebjs_auth/session-${FLEET_MASTER_PHONE_DIGITS}`,
        sim: null,
      }),
    ).toBe(false);

    expect(
      isOrphanedSessionRecord({
        id: '4',
        phoneDigits: 'undefined',
        sessionId: 'undefined',
        state: 'INITIALIZING',
        authDirPath: '.wwebjs_auth/session-undefined',
        sim: null,
      }),
    ).toBe(true);

    const protectedSet = collectProtectedSessionIds(
      [
        {
          phoneDigits: '971509998888',
          sessionId: 'session-971509998888',
          maskedMsisdn: '***8888',
          roleTier: 'HUNTER',
          approvalStatus: 'UNDER_REVIEW',
          isLocked: false,
        },
      ],
      [],
      new Set(),
    );
    expect(protectedSet.has('971509998888')).toBe(true);
    expect(protectedSet.has('session-971509998888')).toBe(true);
    expect(protectedSet.has('linda-outreach-control')).toBe(true);
  });

  it('only flags orphaned auth dir names and respects protected session IDs', () => {
    const protectedIds = new Set([FLEET_MASTER_PHONE_DIGITS, 'undefined']);
    expect(isOrphanedAuthDirName(`session-${FLEET_MASTER_PHONE_DIGITS}`, protectedIds)).toBe(false);
    expect(isOrphanedAuthDirName('session-linda-outreach-control', new Set())).toBe(false);
    expect(isOrphanedAuthDirName('session-undefined', protectedIds)).toBe(false);
    expect(isOrphanedAuthDirName('session-undefined', new Set())).toBe(true);
    expect(isOrphanedAuthDirName('session-971503869886', new Set())).toBe(false);
  });
});
