import { describe, expect, it } from 'vitest';
import {
  maskSessionIdForLog,
  resolveCanonicalSessionId,
  SessionIdValidationError,
} from '../sessionIdCodec.fp.js';
import { buildVaultPaths } from '../sessionVault.fp.js';

describe('sessionIdCodec.fp', () => {
  it('rejects bare session- and malformed inputs with SessionIdValidationError', () => {
    const invalidInputs: unknown[] = ['session-', '', undefined, null, 'ses', 'session', 'session-***'];
    for (const input of invalidInputs) {
      expect(() => resolveCanonicalSessionId(input)).toThrow(SessionIdValidationError);
    }
  });

  it('resolves master aliases, masked suffixes, and E.164 digits to canonical session-971505760056', () => {
    const validInputs = [
      'master',
      'session-master',
      '***0056',
      'session-***0056',
      '971505760056',
      'session-971505760056',
    ];
    for (const input of validInputs) {
      expect(resolveCanonicalSessionId(input, '971505760056')).toBe('session-971505760056');
    }
  });

  it('masks sessionId for AEG-043-P compliant logging', () => {
    expect(maskSessionIdForLog('session-971505760056')).toBe('session-***0056');
    expect(maskSessionIdForLog('')).toBe('<empty>');
  });

  it('buildVaultPaths still guards against bare session- at runtime', () => {
    expect(() => buildVaultPaths('/tmp/vault', '/tmp/quarantine', 'session-')).toThrow(
      'Invalid sessionId format: session-',
    );
  });
});
