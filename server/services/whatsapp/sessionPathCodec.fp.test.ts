import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  maskPhoneAeg043p,
  normalizeE164Digits,
  resolveCanonicalSessionId,
  resolveSessionPaths,
  shouldQuarantineSession,
} from './sessionPathCodec.fp.js';

describe('sessionPathCodec.fp', () => {
  it('normalizes E.164 phone numbers and strips prefixes/suffixes', () => {
    expect(normalizeE164Digits('+971 50-576-0056')).toBe('971505760056');
    expect(normalizeE164Digits('971505760056@c.us')).toBe('971505760056');
    expect(normalizeE164Digits('session-971505760056')).toBe('971505760056');
    expect(() => normalizeE164Digits('abc')).toThrowError(/Invalid E\.164/);
  });

  it('resolves canonical session-<e164> IDs and dynamic paths', () => {
    expect(resolveCanonicalSessionId('+971505760056')).toBe('session-971505760056');

    const paths = resolveSessionPaths('/app', '+971505760056', 123456);
    expect(paths.e164Digits).toBe('971505760056');
    expect(paths.sessionId).toBe('session-971505760056');
    expect(paths.activeDir).toBe(path.join('/app', '.wwebjs_auth', 'session-971505760056'));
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
