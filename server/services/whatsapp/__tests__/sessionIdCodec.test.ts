import { describe, expect, it } from 'vitest';
import path from 'node:path';
import {
  isValidSessionId,
  maskSessionIdForLog,
  normalizeFleetDiskSessionId,
  normalizeSessionId,
  toClientId,
  toSessionDir,
} from '../sessionIdCodec.fp.js';

describe('sessionIdCodec.fp', () => {
  it('accepts session-master and numeric phone session IDs', () => {
    expect(isValidSessionId('session-master')).toBe(true);
    expect(isValidSessionId('session-971505760056')).toBe(true);
    expect(isValidSessionId('sim-1')).toBe(true);
  });

  it('rejects truncated or invalid inputs such as ses', () => {
    expect(isValidSessionId('ses')).toBe(false);
    expect(() => normalizeSessionId('ses')).toThrow(/Invalid sessionId format/);
    expect(() => normalizeSessionId('')).toThrow(/Invalid sessionId format/);
  });

  it('normalizes master and phone digits canonically without truncation', () => {
    expect(normalizeSessionId('master')).toBe('session-971505760056');
    expect(normalizeSessionId('session-master')).toBe('session-971505760056');
    expect(normalizeSessionId('971505760056')).toBe('session-971505760056');
    expect(toClientId('session-master')).toBe('971505760056');
    expect(toClientId('971505760056')).toBe('971505760056');
  });

  it('resolves .wwebjs_auth directory paths canonically (never session-master)', () => {
    const root = path.join('/tmp', '.wwebjs_auth');
    expect(toSessionDir(root, 'session-master')).toBe(path.join(root, 'session-971505760056'));
    expect(toSessionDir(root, '971505760056')).toBe(path.join(root, 'session-971505760056'));
  });

  it('masks phone digits for AEG-043-P logging', () => {
    expect(maskSessionIdForLog('session-971505760056')).toBe('***0056');
    expect(maskSessionIdForLog('session-master')).toBe('session-master');
  });

  it('normalizes raw digits, aliases, and masked IDs via normalizeFleetDiskSessionId', () => {
    expect(normalizeFleetDiskSessionId('971505760056')).toBe('session-971505760056');
    expect(normalizeFleetDiskSessionId('session-master')).toBe('session-971505760056');
    expect(normalizeFleetDiskSessionId('***0056')).toBe('session-971505760056');
    expect(normalizeFleetDiskSessionId('session-971505760056')).toBe('session-971505760056');
  });
});
