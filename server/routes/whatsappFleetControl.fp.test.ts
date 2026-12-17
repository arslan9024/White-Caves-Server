import { describe, expect, it, vi } from 'vitest';

vi.mock('../services/whatsapp/LindaMultiSimPoolService.js', () => ({
  lindaMultiSimPool: { listPoolAccounts: () => [], isSimInCooldown: () => false },
  normalizePhoneDigits: (v: string) => String(v || '').replace(/\D/g, ''),
}));

vi.mock('../services/whatsapp/lindaPoolAccountsConfig.js', () => ({
  loadPoolAccountsConfig: () => [
    {
      phoneNumber: '+971505760056',
      sessionId: 'session-master',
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

describe('resolveFleetSessionId', () => {
  it('resolves session-master and master to canonical master session key', () => {
    expect(resolveFleetSessionId('session-master')).toBe('session-971505760056');
    expect(resolveFleetSessionId('master')).toBe('session-971505760056');
  });

  it('resolves masked and unmasked primary master suffixes to canonical master session key', () => {
    expect(resolveFleetSessionId('***0056')).toBe('session-971505760056');
    expect(resolveFleetSessionId('0056')).toBe('session-971505760056');
    expect(resolveFleetSessionId('971505760056')).toBe('session-971505760056');
    expect(resolveFleetSessionId('+971505760056')).toBe('session-971505760056');
  });

  it('preserves secondary SIM session IDs and formats secondary digits', () => {
    expect(resolveFleetSessionId('session-971501234567')).toBe('session-971501234567');
    expect(resolveFleetSessionId('971501234567')).toBe('session-971501234567');
    expect(resolveFleetSessionId('***4567')).toBe('session-4567');
  });
});
