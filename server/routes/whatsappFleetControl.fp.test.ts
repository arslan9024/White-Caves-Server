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

import { resolveFleetSessionId } from './whatsappFleetControl.fp.js';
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

  it('preserves secondary SIM session IDs and formats secondary digits', () => {
    expect(resolveFleetSessionId('session-971501234567')).toBe('session-971501234567');
    expect(resolveFleetSessionId('971501234567')).toBe('session-971501234567');
    expect(resolveFleetSessionId('***4567')).toBe('session-4567');
  });
});
