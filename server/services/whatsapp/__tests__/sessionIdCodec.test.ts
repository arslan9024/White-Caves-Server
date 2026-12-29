import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { FLEET_MASTER_DISK_SESSION_ID, FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from '../fleet.constants.js';
import {
  formatPhoneSessionId,
  isSovereignMasterPhone,
  isValidSessionId,
  maskSessionIdForLog,
  normalizeFleetDiskSessionId,
  normalizePhoneDigits,
  normalizeSessionId,
  resolveCanonicalPhoneDigits,
  resolveSimSlotIndex,
  toClientId,
  toPhoneDigitsClientId,
  toSessionDir,
} from '../sessionIdCodec.fp.js';

describe('sessionIdCodec.fp', () => {
  it('accepts session-master and canonical phoneDigits session IDs while rejecting legacy slot IDs', () => {
    expect(isValidSessionId(FLEET_MASTER_SESSION_ID)).toBe(true);
    expect(isValidSessionId(FLEET_MASTER_DISK_SESSION_ID)).toBe(true);
    expect(isValidSessionId('session-971501234567')).toBe(true);
    expect(isValidSessionId('971501234567')).toBe(true);
    expect(isValidSessionId('linda-outreach-control')).toBe(true);
    expect(isValidSessionId('session-session-971501234567')).toBe(false);
    expect(isValidSessionId('ses')).toBe(false);
  });

  it('rejects truncated, legacy slot, or double-prefixed inputs', () => {
    const legacySlot = `${['s', 'im'].join('')}-0`;
    const legacySession = `session-${legacySlot}`;
    expect(isValidSessionId(legacySlot)).toBe(false);
    expect(isValidSessionId(legacySession)).toBe(false);
    expect(normalizePhoneDigits(legacySlot)).toBeNull();
    expect(normalizePhoneDigits(legacySession)).toBeNull();
    expect(resolveCanonicalPhoneDigits(legacySlot, [FLEET_MASTER_PHONE_DIGITS])).toBeNull();
    expect(resolveCanonicalPhoneDigits(legacySession, [FLEET_MASTER_PHONE_DIGITS])).toBeNull();
    expect(() => toPhoneDigitsClientId(legacySlot)).toThrow(/Invalid phoneDigits/);
    expect(() => toPhoneDigitsClientId(legacySession)).toThrow(/Invalid phoneDigits/);
    expect(() => normalizeSessionId(legacySlot)).toThrow(/Invalid sessionId format/);
    expect(() => normalizeSessionId(legacySession)).toThrow(/Invalid sessionId format/);
    expect(() => normalizeSessionId('ses')).toThrow(/Invalid sessionId format/);
    expect(() => normalizeSessionId('')).toThrow(/Invalid sessionId format/);
    expect(() => normalizeSessionId('session-session-971505760056')).toThrow(/DOUBLE_PREFIX_FORBIDDEN/);
  });

  it('normalizes master and phone digits canonically without truncation', () => {
    expect(normalizeSessionId('master')).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(normalizeSessionId(FLEET_MASTER_SESSION_ID)).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(normalizeSessionId(FLEET_MASTER_PHONE_DIGITS)).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(toClientId(FLEET_MASTER_SESSION_ID)).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(toClientId(FLEET_MASTER_PHONE_DIGITS)).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(toPhoneDigitsClientId(`+${FLEET_MASTER_PHONE_DIGITS}`)).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(toPhoneDigitsClientId(FLEET_MASTER_SESSION_ID)).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(normalizePhoneDigits('0505760056')).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(formatPhoneSessionId(FLEET_MASTER_PHONE_DIGITS)).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(isSovereignMasterPhone(FLEET_MASTER_PHONE_DIGITS)).toBe(true);
  });

  it('resolves canonical phoneDigits and positional slot indices via findIndex', () => {
    const fleet = ['971505760056', '971501112233', '971504445566'];
    expect(resolveCanonicalPhoneDigits('***2233', fleet)).toBe('971501112233');
    expect(resolveCanonicalPhoneDigits('master', fleet)).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(resolveCanonicalPhoneDigits('***9999', fleet)).toBeNull();

    const ordered = fleet.map((phoneDigits) => ({ phoneDigits }));
    expect(resolveSimSlotIndex(ordered, '971505760056')).toBe(0);
    expect(resolveSimSlotIndex(ordered, '971504445566')).toBe(2);
    expect(resolveSimSlotIndex(ordered, '971509999999')).toBe(-1);
  });

  it('resolves .wwebjs_auth directory paths canonically', () => {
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
