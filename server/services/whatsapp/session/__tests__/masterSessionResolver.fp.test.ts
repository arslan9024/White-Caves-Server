import { describe, expect, it } from 'vitest';
import {
  classifyMasterSessionState,
  maskSessionIdForLog,
  resolveCanonicalMasterSessionId,
} from '../masterSessionResolver.fp.js';

describe('masterSessionResolver.fp', () => {
  it('resolves ***0056 and session-master into session-971505760056', () => {
    expect(resolveCanonicalMasterSessionId('***0056')).toBe('session-971505760056');
    expect(resolveCanonicalMasterSessionId('session-master')).toBe('session-971505760056');
    expect(resolveCanonicalMasterSessionId('master')).toBe('session-971505760056');
    expect(resolveCanonicalMasterSessionId('971505760056')).toBe('session-971505760056');
    expect(resolveCanonicalMasterSessionId('session-971505760056')).toBe('session-971505760056');
  });

  it('rejects truncated or malformed session identifiers like "ses"', () => {
    expect(() => resolveCanonicalMasterSessionId('ses')).toThrow(/Invalid sessionId format/);
    expect(() => resolveCanonicalMasterSessionId('')).toThrow(/Invalid sessionId format/);
  });

  it('masks canonical session IDs per AEG-043-P', () => {
    expect(maskSessionIdForLog('session-971505760056')).toBe('***0056');
  });

  it('classifies session states deterministically', () => {
    expect(classifyMasterSessionState({ isConnected: true })).toBe('READY');
    expect(classifyMasterSessionState({ underReview: true })).toBe('QUARANTINED');
    expect(classifyMasterSessionState({ isRecovering: true })).toBe('RECOVERING_VAULT');
    expect(classifyMasterSessionState({ hasLocalAuthProfile: false, hasValidVaultSnapshot: true })).toBe('RECOVERING_VAULT');
    expect(classifyMasterSessionState({ hasLocalAuthProfile: false, hasValidVaultSnapshot: false })).toBe('NEEDS_PAIRING');
  });
});
