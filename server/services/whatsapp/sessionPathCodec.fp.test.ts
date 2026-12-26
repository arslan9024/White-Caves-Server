import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
import { FLEET_MASTER_DISK_SESSION_ID, FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';
  maskPhoneAeg043p,
  normalizeE164Digits,
  resolveCanonicalSessionId,
  resolveSessionPaths,
  shouldQuarantineSession,
} from './sessionPathCodec.fp.js';

describe('sessionPathCodec.fp', () => {
  it('normalizes E.164 phone numbers and strips prefixes/suffixes', () => {
    expect(normalizeE164Digits('+971 50-576-0056')).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(normalizeE164Digits('971505760056@c.us')).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(normalizeE164Digits(FLEET_MASTER_DISK_SESSION_ID)).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(() => normalizeE164Digits('abc')).toThrowError(/Invalid E\.164/);
  });

  it('resolves canonical session-<e164> IDs and dynamic paths', () => {
    expect(resolveCanonicalSessionId('+971505760056')).toBe(FLEET_MASTER_DISK_SESSION_ID);

    const paths = resolveSessionPaths('/app', '+971505760056', 123456);
    expect(paths.e164Digits).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(paths.sessionId).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(paths.activeDir).toBe(path.join('/app', '.wwebjs_auth', FLEET_MASTER_DISK_SESSION_ID));
    expect(paths.backupArchive).toBe(path.join('/app', '.wwebjs_auth_backups', '971505760056.tar.gz'));
    expect(paths.backupChecksum).toBe(path.join('/app', '.wwebjs_auth_backups', '971505760056.tar.gz.sha256'));
    expect(paths.retiredDir).toBe(path.join('/app', '.wwebjs_auth', '.retired', '971505760056-123456'));
  });

  it('never quarantines on RESTART, TIMEOUT, or CRASH, and quarantines on LOGOUT', () => {
    expect(shouldQuarantineSession('RESTART', true)).toBe(false);
    expect(shouldQuarantineSession('RESTART', false)).toBe(false);
    expect(shouldQuarantineSession('TIMEOUT', true)).toBe(false);
    expect(shouldQuarantineSession('CRASH', true)).toBe(false);

    expect(shouldQuarantineSession('LOGOUT', true)).toBe(true);
    expect(shouldQuarantineSession('UNPAIRED', true)).toBe(true);
    expect(shouldQuarantineSession('CONFLICT', true)).toBe(true);
    expect(shouldQuarantineSession('TOS_BLOCK', true)).toBe(true);
    expect(shouldQuarantineSession(null, false)).toBe(true);
    expect(shouldQuarantineSession(null, true)).toBe(false);
  });

  it('masks phone numbers per AEG-043-P', () => {
    expect(maskPhoneAeg043p('+971505760056')).toBe('+971***0056');
  });
});
