import { describe, it, expect } from 'vitest';
import {
  isValidE164,
  normalizePhoneCollection,
  parsePhoneNumber,
  toDigitsOnly,
  toE164,
  toLocalDisplay,
  toMaskedPhone,
  toWhatsAppJid,
} from './phoneNumber.fp';

describe('phoneNumber.fp', () => {
  it('normalizes local UAE 0553633595 to canonical E.164 +971553633595', () => {
    const res = parsePhoneNumber('0553633595');
    expect(res.ok).toBe(true);
    expect(res.data?.e164).toBe('+971553633595');
    expect(res.data?.countryIso2).toBe('AE');
    expect(res.data?.dialCode).toBe('+971');
    expect(res.data?.nationalNumber).toBe('553633595');
  });

  it('derives JID, digits, masked, and local display from E.164', () => {
    const res = parsePhoneNumber('+971553633595');
    expect(res.ok).toBe(true);
    const phone = res.data!;
    expect(toDigitsOnly(phone.e164)).toBe('971553633595');
    expect(toWhatsAppJid(phone.e164)).toBe('971553633595@s.whatsapp.net');
    expect(toMaskedPhone(phone.e164)).toBe('***3595');
    expect(toLocalDisplay(phone)).toBe('055 363 3595');
  });

  it('rejects masked or invalid numbers', () => {
    expect(isValidE164('***3595')).toBe(false);
    expect(toE164('***3595')).toBeNull();
  });

  it('deduplicates a collection of raw phone numbers by canonical E.164', () => {
    const collection = normalizePhoneCollection([
      '0553633595',
      '+971553633595',
      '971553633595@s.whatsapp.net',
      '+971505760056',
    ]);
    expect(collection.map(p => p.e164)).toEqual(['+971553633595', '+971505760056']);
  });
});
