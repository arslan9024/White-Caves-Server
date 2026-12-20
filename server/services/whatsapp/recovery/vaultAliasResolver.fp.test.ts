import { describe, expect, it } from 'vitest';
import { resolveVaultKeyForSim } from './vaultAliasResolver.fp.js';

const BACKUPS = [
  '971505110636',
  '971505760056',
  '971559156636',
  '971563616136',
  '971589969886',
];

describe('vaultAliasResolver.fp', () => {
  it('resolves sim-0 with maskedMsisdn ***0056 to 971505760056 via UNIQUE_SUFFIX', () => {
    const res = resolveVaultKeyForSim({
      simId: 'sim-0',
      sessionId: 'session-sim-0',
      maskedMsisdn: '***0056',
      availableBackupKeys: BACKUPS,
    });
    expect(res).toEqual({ resolvedKey: '971505760056', strategy: 'UNIQUE_SUFFIX' });
  });

  it('resolves exact session-971505760056 match via EXACT', () => {
    const res = resolveVaultKeyForSim({
      simId: 'session-971505760056',
      availableBackupKeys: BACKUPS,
    });
    expect(res).toEqual({ resolvedKey: '971505760056', strategy: 'EXACT' });
  });

  it('resolves +971589969886 via DIGITS', () => {
    const res = resolveVaultKeyForSim({
      simId: 'sim-04-hunter',
      phoneE164: '+971589969886',
      availableBackupKeys: BACKUPS,
    });
    expect(res).toEqual({ resolvedKey: '971589969886', strategy: 'DIGITS' });
  });

  it('fails closed when multiple backups share the same 4-digit suffix', () => {
    const res = resolveVaultKeyForSim({
      simId: 'sim-ambiguous',
      maskedMsisdn: '***0056',
      availableBackupKeys: ['971505760056', '971555760056'],
    });
    expect(res).toEqual({ resolvedKey: null, strategy: 'NONE' });
  });
});
