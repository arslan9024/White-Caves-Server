import { describe, expect, it } from 'vitest';
import {
  MASTER_CANONICAL_KEY,
  deduplicateByCanonicalKey,
  normalizePhoneDigits,
  resolveCanonicalIdentity,
} from './sessionIdentityCodec.fp';

describe('sessionIdentityCodec.fp', () => {
  it('normalizes UAE local, international, and E.164 phone formats', () => {
    expect(normalizePhoneDigits('0505760056')).toBe('971505760056');
    expect(normalizePhoneDigits('+971 50 576 0056')).toBe('971505760056');
    expect(normalizePhoneDigits('971505760056')).toBe('971505760056');
    expect(normalizePhoneDigits('505760056')).toBe('971505760056');
  });

  it('aliases master phone number and session-master to the same canonical identity', () => {
    const masterPhone = '971505760056';
    const byAlias = resolveCanonicalIdentity('session-master', masterPhone);
    const byPhone = resolveCanonicalIdentity('0505760056', masterPhone);
    const bySessionPhone = resolveCanonicalIdentity('session-971505760056', masterPhone);

    expect(byAlias.canonicalSimKey).toBe(MASTER_CANONICAL_KEY);
    expect(byPhone.canonicalSimKey).toBe(MASTER_CANONICAL_KEY);
    expect(bySessionPhone.canonicalSimKey).toBe(MASTER_CANONICAL_KEY);
    expect(byPhone.canonicalFolderName).toBe(MASTER_CANONICAL_KEY);
  });

  it('deduplicates items by canonicalSimKey and pins session-master first', () => {
    const items = [
      { id: '971509993595', label: 'SIM 3' },
      { id: '0505760056', label: 'Master by phone' },
      { id: 'session-master', label: 'Master by alias' },
      { id: '+971509993595', label: 'SIM 3 duplicate' },
    ];

    const deduped = deduplicateByCanonicalKey(items, (i) => i.id, '971505760056');
    expect(deduped).toHaveLength(2);
    expect(deduped[0].label).toBe('Master by phone');
    expect(deduped[1].label).toBe('SIM 3');
  });
});
