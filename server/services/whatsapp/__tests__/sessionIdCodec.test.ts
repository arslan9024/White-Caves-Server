import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { FLEET_MASTER_DISK_SESSION_ID, FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from '../fleet.constants.js';
import {
  isValidSessionId,
  maskSessionIdForLog,
  normalizeFleetDiskSessionId,
  normalizeSessionId,
  toClientId,
  toPhoneDigitsClientId,
  toSessionDir,
} from '../sessionIdCodec.fp.js';

describe('sessionIdCodec.fp', () => {
  it('accepts session-master and numeric phone session IDs', () => {
    expect(isValidSessionId(FLEET_MASTER_SESSION_ID)).toBe(true);
    expect(isValidSessionId(FLEET_MASTER_DISK_SESSION_ID)).toBe(true);
    expect(isValidSessionId('sim-1')).toBe(true);
  });

  it('rejects truncated or invalid inputs such as ses', () => {
    expect(isValidSessionId('ses')).toBe(false);
    expect(() => normalizeSessionId('ses')).toThrow(/Invalid sessionId format/);
    expect(() => normalizeSessionId('')).toThrow(/Invalid sessionId format/);
  });

  it('normalizes master and phone digits canonically without truncation', () => {
    expect(normalizeSessionId('master')).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(normalizeSessionId(FLEET_MASTER_SESSION_ID)).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(normalizeSessionId(FLEET_MASTER_PHONE_DIGITS)).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(toClientId(FLEET_MASTER_SESSION_ID)).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(toClientId(FLEET_MASTER_PHONE_DIGITS)).toBe(FLEET_MASTER_PHONE_DIGITS);
  });

  it('resolves .wwebjs_auth directory paths canonically (never session-master)', () => {
    const root = path.join('/tmp', '.wwebjs_auth');
    expect(toSessionDir(root, FLEET_MASTER_SESSION_ID)).toBe(path.join(root, FLEET_MASTER_DISK_SESSION_ID));
    expect(toSessionDir(root, FLEET_MASTER_PHONE_DIGITS)).toBe(path.join(root, FLEET_MASTER_DISK_SESSION_ID));
  });

  it('masks phone digits for AEG-043-P logging', () => {
    expect(maskSessionIdForLog(FLEET_MASTER_DISK_SESSION_ID)).toBe('***0056');
    expect(maskSessionIdForLog(FLEET_MASTER_SESSION_ID)).toBe(FLEET_MASTER_SESSION_ID);
  });

  it('normalizes raw digits, aliases, and masked IDs via normalizeFleetDiskSessionId', () => {
    expect(normalizeFleetDiskSessionId(FLEET_MASTER_PHONE_DIGITS)).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(normalizeFleetDiskSessionId(FLEET_MASTER_SESSION_ID)).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(normalizeFleetDiskSessionId('***0056')).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(normalizeFleetDiskSessionId(FLEET_MASTER_DISK_SESSION_ID)).toBe(FLEET_MASTER_DISK_SESSION_ID);
  });
});
