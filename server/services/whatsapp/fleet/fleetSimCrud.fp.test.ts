import { describe, expect, it } from 'vitest';
import {
  findDuplicateFleetSim,
  generateNextSimId,
  normalizeAndValidateE164,
  resolveHourlyLimit,
  resolvePoolRole,
  resolveSimTier,
} from './fleetSimCrud.fp.js';
import type { PoolAccountConfig } from '../lindaPoolAccountsConfig.js';
import { FLEET_MASTER_DISK_SESSION_ID, FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';

describe('fleetSimCrud.fp', () => {
  it('normalizes and validates E.164 UAE and international numbers', () => {
    expect(normalizeAndValidateE164(' +971 50-123-4567 ')).toEqual({
      valid: true,
      e164: '+971501234567',
      digits: '971501234567',
    });

    expect(normalizeAndValidateE164('00971501234567')).toEqual({
      valid: true,
      e164: '+971501234567',
      digits: '971501234567',
    });

    expect(normalizeAndValidateE164('12345').valid).toBe(false);
    expect(normalizeAndValidateE164('').valid).toBe(false);
  });

  it('detects duplicate phone numbers across fleet SIMs while excluding self on edit', () => {
    const accounts: PoolAccountConfig[] = [
      {
        id: 'sim-01-master',
        phoneNumber: '+971505760056',
        sessionId: FLEET_MASTER_DISK_SESSION_ID,
        displayName: 'Primary Master',
        role: 'master',
        simTier: 'PRIMARY_MASTER_CLOSER',
        hourlyLimit: 25,
      },
      {
        id: 'sim-07-hunter',
        phoneNumber: '+971505845825',
        sessionId: 'session-971505845825',
        displayName: 'Hunter SIM 07 — DH2 Discovery',
        role: 'servant',
        simTier: 'HUNTER_OUTREACH',
        hourlyLimit: 18,
      },
    ];

    expect(findDuplicateFleetSim(accounts, FLEET_MASTER_PHONE_DIGITS)?.id).toBe('sim-01-master');
    expect(findDuplicateFleetSim(accounts, FLEET_MASTER_PHONE_DIGITS, 'sim-01-master')).toBeUndefined();
    expect(findDuplicateFleetSim(accounts, '971509999999')).toBeUndefined();
  });

  it('resolves probation pacing, roles, tiers, and next SIM IDs', () => {
    expect(resolveHourlyLimit('probation', 'PROBATION_2X_STRICT')).toBe(2);
    expect(resolveHourlyLimit('master', 'PRIMARY_MASTER_CLOSER')).toBe(25);
    expect(resolveHourlyLimit('hunter', 'HUNTER_OUTREACH')).toBe(18);
    expect(resolvePoolRole('hunter')).toBe('servant');
    expect(resolveSimTier('master')).toBe('PRIMARY_MASTER_CLOSER');
    expect(generateNextSimId([], 'probation')).toBe('sim-01-probation');
  });
});
