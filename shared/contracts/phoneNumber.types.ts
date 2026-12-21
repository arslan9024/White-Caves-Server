/**
 * @file phoneNumber.types.ts
 * @description Canonical PhoneNumber entity, collection, and country code types (AEG-042, AEG-052).
 */

export type E164Phone = `+${string}`;
export type WhatsAppJid = `${string}@s.whatsapp.net` | `${string}@c.us`;

export interface CountryCodeSpec {
  readonly iso2: string;
  readonly name: string;
  readonly dialCode: `+${string}`;
  readonly localPrefix: string;
  readonly minNationalLength: number;
  readonly maxNationalLength: number;
}

/** Single PhoneNumber entity (canonical E.164 as SSOT). */
export interface PhoneNumber {
  readonly e164: E164Phone;
  readonly countryIso2: string;
  readonly dialCode: `+${string}`;
  readonly nationalNumber: string;
}

/** Collection of PhoneNumber entities (AEG-052). */
export type PhoneNumberCollection = readonly PhoneNumber[];

export interface PhoneParseResult {
  readonly ok: boolean;
  readonly data?: PhoneNumber;
  readonly error?: string;
}
