import { describe, it, expect } from 'vitest';
import { normalizeUaeOrIntlPhone, normalizePhoneList } from './marySheetSync.fp.js';

describe('marySheetSync.fp', () => {
  it('normalizes UAE and international numbers to E.164', () => {
    expect(normalizeUaeOrIntlPhone('0506276643')).toBe('+971506276643');
    expect(normalizeUaeOrIntlPhone('00971508624541')).toBe('+971508624541');
    expect(normalizeUaeOrIntlPhone('971|0')).toBeNull();
    expect(normalizeUaeOrIntlPhone('971')).toBeNull();
  });

  it('deduplicates normalized phone lists', () => {
    expect(normalizePhoneList(['0506276643', '+971506276643', '0'])).toEqual(['+971506276643']);
  });
});
