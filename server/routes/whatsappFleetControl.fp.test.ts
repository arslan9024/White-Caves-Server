import { describe, expect, it, vi } from 'vitest';

vi.mock('../services/whatsapp/LindaMultiSimPoolService.js', () => ({
  lindaMultiSimPool: { listPoolAccounts: () => [], isSimInCooldown: () => false },
  normalizePhoneDigits: (v: string) => String(v || '').replace(/\D/g, ''),
}));

vi.mock('../services/whatsapp/lindaPoolAccountsConfig.js', () => ({
  loadPoolAccountsConfig: () => [
    {
      phoneNumber: '+971505760056',
      sessionId: FLEET_MASTER_SESSION_ID,
      role: 'MASTER',
    },
    {
      phoneNumber: '+971501234567',
      sessionId: 'session-971501234567',
      role: 'SECONDARY',
    },
  ],
}));

import {
  buildCurrentFleetEntries,
  formatVaultVerifyResponse,
  isSovereignMasterControlTarget,
  resolveFleetSessionId,
  validateControlMutationProtection,
} from './whatsappFleetControl.fp.js';
import { FLEET_MASTER_DISK_SESSION_ID, FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from '../services/whatsapp/fleet.constants.js';

describe('resolveFleetSessionId', () => {
  it('resolves session-master and master to canonical master session key', () => {
    expect(resolveFleetSessionId(FLEET_MASTER_SESSION_ID)).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(resolveFleetSessionId('master')).toBe(FLEET_MASTER_DISK_SESSION_ID);
  });

  it('resolves masked and unmasked primary master suffixes to canonical master session key', () => {
    expect(resolveFleetSessionId('***0056')).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(resolveFleetSessionId('0056')).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(resolveFleetSessionId(FLEET_MASTER_PHONE_DIGITS)).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(resolveFleetSessionId('+971505760056')).toBe(FLEET_MASTER_DISK_SESSION_ID);
  });

  it('preserves secondary SIM session IDs, resolves unique masked secondary suffix, and rejects invalid/adversarial inputs', () => {
    expect(resolveFleetSessionId('session-971501234567')).toBe('session-971501234567');
    expect(resolveFleetSessionId('971501234567')).toBe('session-971501234567');
    expect(resolveFleetSessionId('***4567')).toBe('session-971501234567');

    // Adversarial inputs must fail closed with '' (never produce session-, session-0, or session-session-*)
    expect(resolveFleetSessionId('')).toBe('');
    expect(resolveFleetSessionId(`${'sim'}-0`)).toBe('');
    expect(resolveFleetSessionId(`session-${'sim'}-0`)).toBe('');
    expect(resolveFleetSessionId('***9999')).toBe('');
    expect(resolveFleetSessionId('session-session-971501112233')).toBe('');
  });
});

describe('whatsappFleetControl.fp BUG-6 & Master/Last-4 Boundaries', () => {
  it('buildCurrentFleetEntries never leaks phoneE164 and identifies Master without slot index', () => {
    const entries = buildCurrentFleetEntries();
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      expect(entry).not.toHaveProperty('phoneE164');
      expect(entry.phoneDigits).toMatch(/^[1-9]\d{6,14}$/);
      expect(entry.maskedPhone).toMatch(/^\*\*\*\d{4}$/);
    }
    const master = entries.find((e) => e.phoneDigits === FLEET_MASTER_PHONE_DIGITS);
    expect(master).toBeDefined();
    expect(master?.maskedPhone).toBe('***0056');
  });

  it('distinguishes secondary phone sharing last 4 digits from Sovereign Master and masks vault verify output', () => {
    const sameLast4Secondary = '971501110056';
    expect(isSovereignMasterControlTarget(sameLast4Secondary)).toBe(false);
    expect(isSovereignMasterControlTarget(FLEET_MASTER_PHONE_DIGITS)).toBe(true);

    const masterGuard = validateControlMutationProtection({
      phoneDigits: FLEET_MASTER_PHONE_DIGITS,
      role: 'hunter',
    });
    expect(masterGuard.ok).toBe(false);

    const verify = formatVaultVerifyResponse(sameLast4Secondary, ['latest'], [], null, true);
    expect(verify.phoneDigits).toBe(sameLast4Secondary);
    expect(verify.maskedPhone).toBe('***0056');
    expect(verify).not.toHaveProperty('phoneE164');
  });
});
