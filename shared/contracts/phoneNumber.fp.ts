/**
 * @file phoneNumber.fp.ts
 * @description Pure functional phone number converters & collection helpers powered by libphonenumber-js (AEG-042, AEG-052).
 * Canonical storage format is E.164 (+971553633595). All other formats are derived.
 */
import { parsePhoneNumberFromString } from 'libphonenumber-js';
type CountryCode = NonNullable<Parameters<typeof parsePhoneNumberFromString>[1]>;
import { DEFAULT_COUNTRY_ISO2, E164_REGEX } from './countryCodes.constants';
import type {
  E164Phone,
  PhoneNumber,
  PhoneNumberCollection,
  PhoneParseResult,
  WhatsAppJid,
} from './phoneNumber.types';

export function isValidE164(value: string): value is E164Phone {
  return E164_REGEX.test(value.trim());
}

/**
 * Normalizes any raw phone input (local 055..., 97155..., +97155..., or JID) into a PhoneNumber entity.
 */
export function parsePhoneNumber(
  raw: string,
  defaultIso2: CountryCode = DEFAULT_COUNTRY_ISO2 as CountryCode
): PhoneParseResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Phone number is required.' };
  }

  // Strip WhatsApp JID suffix if present
  const withoutJid = trimmed.replace(/@(s\.whatsapp\.net|c\.us|lid)$/i, '');
  const parsed = parsePhoneNumberFromString(withoutJid, defaultIso2);

  if (!parsed || !parsed.isValid()) {
    return {
      ok: false,
      error: 'Must be a valid phone number (e.g. +971553633595 or 0553633595).',
    };
  }

  return {
    ok: true,
    data: {
      e164: parsed.number as E164Phone,
      countryIso2: parsed.country ?? 'UNKNOWN',
      dialCode: `+${parsed.countryCallingCode}`,
      nationalNumber: parsed.nationalNumber,
    },
  };
}

export function toE164(
  raw: string,
  defaultIso2: CountryCode = DEFAULT_COUNTRY_ISO2 as CountryCode
): E164Phone | null {
  const res = parsePhoneNumber(raw, defaultIso2);
  return res.ok && res.data ? res.data.e164 : null;
}

export function toDigitsOnly(e164: E164Phone): string {
  return e164.slice(1);
}

export function toWhatsAppJid(
  e164: E164Phone,
  domain: 's.whatsapp.net' | 'c.us' = 's.whatsapp.net'
): WhatsAppJid {
  return `${toDigitsOnly(e164)}@${domain}`;
}

export function toMaskedPhone(e164: E164Phone, visibleTail: number = 4): string {
  const digits = toDigitsOnly(e164);
  if (digits.length <= visibleTail) return `***${digits}`;
  return `***${digits.slice(-visibleTail)}`;
}

export function toLocalDisplay(phone: PhoneNumber): string {
  const parsed = parsePhoneNumberFromString(phone.e164);
  return parsed ? parsed.formatNational() : phone.nationalNumber;
}

/** Collection helper: parse & deduplicate a batch of raw numbers by canonical E.164. */
export function normalizePhoneCollection(
  rawNumbers: readonly string[],
  defaultIso2: CountryCode = DEFAULT_COUNTRY_ISO2 as CountryCode
): PhoneNumberCollection {
  const seen = new Set<E164Phone>();
  const result: PhoneNumber[] = [];
  for (const raw of rawNumbers) {
    const parsed = parsePhoneNumber(raw, defaultIso2);
    if (parsed.ok && parsed.data && !seen.has(parsed.data.e164)) {
      seen.add(parsed.data.e164);
      result.push(parsed.data);
    }
  }
  return result;
}
