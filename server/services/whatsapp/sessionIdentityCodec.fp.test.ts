import { describe, expect, it } from 'vitest';
import {
  FLEET_MASTER_DISK_SESSION_ID,
  FLEET_MASTER_PHONE_DIGITS,
  FLEET_MASTER_SESSION_ID,
} from './fleet.constants.js';
import {
  MASTER_CANONICAL_KEY,
  MASTER_CLIENT_ID,
  deduplicateByCanonicalKey,
  normalizePhoneDigits,
  resolveCanonicalIdentity,
} from './sessionIdentityCodec.fp.js';

describe('sessionIdentityCodec.fp', () => {
  it('normalizes UAE local, international, and E.164 phone formats', () => {
    expect(normalizePhoneDigits('0505760056')).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(normalizePhoneDigits('+971 50 576 0056')).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(normalizePhoneDigits(FLEET_MASTER_PHONE_DIGITS)).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(normalizePhoneDigits('505760056')).toBe(FLEET_MASTER_PHONE_DIGITS);
  });

  it('aliases master phone number and session-master to canonical session-<phoneDigits>', () => {
    const masterPhone = FLEET_MASTER_PHONE_DIGITS;
    const byAlias = resolveCanonicalIdentity(FLEET_MASTER_SESSION_ID, masterPhone);
    const byPhone = resolveCanonicalIdentity('0505760056', masterPhone);
    const bySessionPhone = resolveCanonicalIdentity(FLEET_MASTER_DISK_SESSION_ID, masterPhone);

    expect(MASTER_CANONICAL_KEY).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(MASTER_CLIENT_ID).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(byAlias.canonicalSimKey).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(byAlias.canonicalFolderName).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(byAlias.clientId).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(byAlias.isMaster).toBe(true);
    expect(byPhone.canonicalSimKey).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(byPhone.canonicalFolderName).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(byPhone.clientId).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(bySessionPhone.canonicalSimKey).toBe(FLEET_MASTER_DISK_SESSION_ID);
  });

  it('deduplicates items by canonicalSimKey and pins master first', () => {
    const items = [
      { id: '971509993595', label: 'SIM 3' },
      { id: '0505760056', label: 'Master by phone' },
      { id: FLEET_MASTER_SESSION_ID, label: 'Master by alias' },
      { id: '+971509993595', label: 'SIM 3 duplicate' },
    ];

    const deduped = deduplicateByCanonicalKey(items, (i) => i.id, FLEET_MASTER_PHONE_DIGITS);
    expect(deduped).toHaveLength(2);
    expect(deduped[0].label).toBe('Master by phone');
    expect(deduped[1].label).toBe('SIM 3');
  });
});
