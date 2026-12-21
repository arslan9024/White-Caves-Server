/**
 * @file countryCodes.constants.ts
 * @description Canonical country calling code specifications (AEG-042 SSOT).
 */
import type { CountryCodeSpec } from './phoneNumber.types';

export const DEFAULT_COUNTRY_ISO2 = 'AE';
export const DEFAULT_DIAL_CODE = '+971' as const;

export const COUNTRY_CODES: readonly CountryCodeSpec[] = [
  {
    iso2: 'AE',
    name: 'United Arab Emirates',
    dialCode: '+971',
    localPrefix: '0',
    minNationalLength: 9,
    maxNationalLength: 9,
  },
  {
    iso2: 'SA',
    name: 'Saudi Arabia',
    dialCode: '+966',
    localPrefix: '0',
    minNationalLength: 9,
    maxNationalLength: 9,
  },
  {
    iso2: 'GB',
    name: 'United Kingdom',
    dialCode: '+44',
    localPrefix: '0',
    minNationalLength: 10,
    maxNationalLength: 10,
  },
  {
    iso2: 'US',
    name: 'United States',
    dialCode: '+1',
    localPrefix: '',
    minNationalLength: 10,
    maxNationalLength: 10,
  },
  {
    iso2: 'PK',
    name: 'Pakistan',
    dialCode: '+92',
    localPrefix: '0',
    minNationalLength: 10,
    maxNationalLength: 10,
  },
  {
    iso2: 'IN',
    name: 'India',
    dialCode: '+91',
    localPrefix: '0',
    minNationalLength: 10,
    maxNationalLength: 10,
  },
] as const;

export const E164_REGEX = /^\+[1-9]\d{7,14}$/;
