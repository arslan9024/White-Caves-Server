import { describe, expect, it } from 'vitest';
import {
  classifyLeadNameCulture,
  classifyLeadPhone,
  normalizeAkoyaEmail,
  normalizeAkoyaPhone,
  runAkoyaLeadHygiene,
} from './akoyaLeadHygiene.fp.js';

describe('akoyaLeadHygiene.fp — SANCTUM-D2-OPS Hygiene & Tiering', () => {
  it('normalizes E.164 phones and quarantines invalid placeholders', () => {
    expect(normalizeAkoyaPhone('971|501234567')).toBe('+971501234567');
    expect(normalizeAkoyaPhone('0501234567')).toBe('+971501234567');
    expect(normalizeAkoyaPhone('00971501234567')).toBe('+971501234567');
    expect(normalizeAkoyaPhone('0')).toBeNull();
    expect(normalizeAkoyaPhone('971')).toBeNull();
    expect(normalizeAkoyaPhone('.')).toBeNull();
    it('classifies UAE vs international phones and lead name cultures for Nina', () => {
    expect(normalizeAkoyaPhone('00447700900123')).toBe('+447700900123');
    expect(classifyLeadPhone('+971501234567')).toEqual({ isUae: true, region: 'UAE' });
    expect(classifyLeadPhone('+447700900123')).toEqual({ isUae: false, region: 'EUROPE' });
    expect(classifyLeadPhone('+966501234567')).toEqual({ isUae: false, region: 'GCC' });

    expect(classifyLeadNameCulture('Saeed Alzaabi')).toBe('ARABIC_MUSLIM');
    expect(classifyLeadNameCulture('Imran Khan')).toBe('SOUTH_ASIAN_MUSLIM');
    expect(classifyLeadNameCulture('Rahul Sharma')).toBe('INDIAN_HINDU');
    expect(classifyLeadNameCulture('Emma Taylor')).toBe('ENGLISH_WESTERN');
  });
});

  it('fixes email typos and strips 0 placeholders', () => {
    expect(normalizeAkoyaEmail(' Owner@GMIL.COM ')).toBe('owner@gmail.com');
    expect(normalizeAkoyaEmail('0')).toBeNull();
    it('classifies UAE vs international phones and lead name cultures for Nina', () => {
    expect(normalizeAkoyaPhone('00447700900123')).toBe('+447700900123');
    expect(classifyLeadPhone('+971501234567')).toEqual({ isUae: true, region: 'UAE' });
    expect(classifyLeadPhone('+447700900123')).toEqual({ isUae: false, region: 'EUROPE' });
    expect(classifyLeadPhone('+966501234567')).toEqual({ isUae: false, region: 'GCC' });

    expect(classifyLeadNameCulture('Saeed Alzaabi')).toBe('ARABIC_MUSLIM');
    expect(classifyLeadNameCulture('Imran Khan')).toBe('SOUTH_ASIAN_MUSLIM');
    expect(classifyLeadNameCulture('Rahul Sharma')).toBe('INDIAN_HINDU');
    expect(classifyLeadNameCulture('Emma Taylor')).toBe('ENGLISH_WESTERN');
  });
});

  it('deduplicates co-owners, tags Portfolio_Owner, and ranks Tier 1/2/3', () => {
    const res = runAkoyaLeadHygiene([
      {
        upid: 'D2-TH-507',
        sdNumber: 'SD507',
        ownerId: 'OWN-1',
        ownerName: 'Saeed Alzaabi',
        cluster: 'Vardon',
        unitStatus: 'Vacant',
        phone: '971|501112233',
      },
      {
        upid: 'D2-TH-507',
        sdNumber: 'SD507',
        ownerId: 'OWN-1',
        ownerName: 'Saeed Alzaabi',
        cluster: 'Vardon',
        unitStatus: 'Vacant',
        phone: '0501112233',
      },
      {
        upid: 'D2-TH-508',
        sdNumber: 'SD508',
        ownerId: 'OWN-1',
        ownerName: 'Saeed Alzaabi',
        cluster: 'Vardon',
        unitStatus: 'Rented',
        phone: '+447700900123',
      },
      {
        upid: 'D2-TH-999',
        phone: '0',
        email: '0',
      },
    ]);

    expect(res.dedupedCount).toBe(1);
    expect(res.quarantined).toHaveLength(1);
    expect(res.cleanLeads).toHaveLength(2);
    expect(res.cleanLeads[0].tier).toBe('TIER_1');
    expect(res.cleanLeads[0].isPortfolioOwner).toBe(true);
    expect(res.cleanLeads[1].tier).toBe('TIER_2');
    it('classifies UAE vs international phones and lead name cultures for Nina', () => {
    expect(normalizeAkoyaPhone('00447700900123')).toBe('+447700900123');
    expect(classifyLeadPhone('+971501234567')).toEqual({ isUae: true, region: 'UAE' });
    expect(classifyLeadPhone('+447700900123')).toEqual({ isUae: false, region: 'EUROPE' });
    expect(classifyLeadPhone('+966501234567')).toEqual({ isUae: false, region: 'GCC' });

    expect(classifyLeadNameCulture('Saeed Alzaabi')).toBe('ARABIC_MUSLIM');
    expect(classifyLeadNameCulture('Imran Khan')).toBe('SOUTH_ASIAN_MUSLIM');
    expect(classifyLeadNameCulture('Rahul Sharma')).toBe('INDIAN_HINDU');
    expect(classifyLeadNameCulture('Emma Taylor')).toBe('ENGLISH_WESTERN');
  });
});
  it('classifies UAE vs international phones and lead name cultures for Nina', () => {
    expect(normalizeAkoyaPhone('00447700900123')).toBe('+447700900123');
    expect(classifyLeadPhone('+971501234567')).toEqual({ isUae: true, region: 'UAE' });
    expect(classifyLeadPhone('+447700900123')).toEqual({ isUae: false, region: 'EUROPE' });
    expect(classifyLeadPhone('+966501234567')).toEqual({ isUae: false, region: 'GCC' });

    expect(classifyLeadNameCulture('Saeed Alzaabi')).toBe('ARABIC_MUSLIM');
    expect(classifyLeadNameCulture('Imran Khan')).toBe('SOUTH_ASIAN_MUSLIM');
    expect(classifyLeadNameCulture('Rahul Sharma')).toBe('INDIAN_HINDU');
    expect(classifyLeadNameCulture('Emma Taylor')).toBe('ENGLISH_WESTERN');
  });
});
