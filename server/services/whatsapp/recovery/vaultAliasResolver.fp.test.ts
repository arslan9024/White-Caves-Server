import { describe, expect, it } from 'vitest';
import { resolveVaultKeyForSim } from './vaultAliasResolver.fp.js';
import {
  FLEET_MASTER_DISK_SESSION_ID,
  FLEET_MASTER_PHONE_DIGITS,
  FLEET_MASTER_SESSION_ID,
} from '../fleet.constants.js';

const BACKUPS = [
  '971505110636',
  FLEET_MASTER_PHONE_DIGITS,
  '971559156636',
  '971563616136',
  '971589969886',
];

describe('vaultAliasResolver.fp', () => {
  it('resolves master alias to FLEET_MASTER_PHONE_DIGITS via EXACT', () => {
    const res = resolveVaultKeyForSim({
      phoneDigits: 'master',
      sessionId: FLEET_MASTER_SESSION_ID,
      availableBackupKeys: BACKUPS,
    });
    expect(res).toEqual({ resolvedKey: FLEET_MASTER_PHONE_DIGITS, strategy: 'EXACT' });
  });

  it('resolves maskedMsisdn ***0056 to 971505760056 via UNIQUE_SUFFIX', () => {
    const res = resolveVaultKeyForSim({
      maskedMsisdn: '***0056',
      availableBackupKeys: BACKUPS,
    });
    expect(res).toEqual({ resolvedKey: FLEET_MASTER_PHONE_DIGITS, strategy: 'UNIQUE_SUFFIX' });
  });

  it('resolves exact session-971505760056 match via EXACT', () => {
    const res = resolveVaultKeyForSim({
      phoneDigits: FLEET_MASTER_DISK_SESSION_ID,
      availableBackupKeys: BACKUPS,
    });
    expect(res).toEqual({ resolvedKey: FLEET_MASTER_PHONE_DIGITS, strategy: 'EXACT' });
  });

  it('resolves +971589969886 via DIGITS', () => {
    const res = resolveVaultKeyForSim({
      phoneE164: '+971589969886',
      availableBackupKeys: BACKUPS,
    });
    expect(res).toEqual({ resolvedKey: '971589969886', strategy: 'DIGITS' });
  });

  it('fails closed when multiple backups share the same 4-digit suffix', () => {
    const res = resolveVaultKeyForSim({
      maskedMsisdn: '***0056',
      availableBackupKeys: [FLEET_MASTER_PHONE_DIGITS, '971555760056'],
    });
    expect(res).toEqual({ resolvedKey: null, strategy: 'NONE' });
  });
});
