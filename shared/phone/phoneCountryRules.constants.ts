/**
 * phoneCountryRules.constants.ts
 * Canonical E.164 country dialing rules, UAE mobile/landline prefixes, and JID constants.
 * Governance: AEG-042 (< 350 lines), Zero Hardcoded Values in logic.
 */

export interface CountryDialRule {
  readonly iso2: string;
  readonly dialCode: string;
  readonly minNationalDigits: number;
  readonly maxNationalDigits: number;
}

export const DEFAULT_COUNTRY_CODE = '971' as const;
export const DEFAULT_COUNTRY_ISO2 = 'AE' as const;

export const E164_MIN_DIGITS = 7;
export const E164_MAX_DIGITS = 15;
export const UAE_MOBILE_TOTAL_DIGITS = 12;
export const UAE_LOCAL_MOBILE_DIGITS = 10;
export const UAE_BARE_MOBILE_DIGITS = 9;
export const UAE_TRUNK_ZERO_TOTAL_DIGITS = 13;

export const UAE_MOBILE_PREFIXES = ['50', '52', '54', '55', '56', '58'] as const;
export const UAE_LANDLINE_AREA_CODES = ['2', '3', '4', '6', '7', '9'] as const;

export const JID_DOMAINS = {
  CUS: '@c.us',
  WHATSAPP_NET: '@s.whatsapp.net',
  LID: '@lid',
  GROUP: '@g.us',
  BROADCAST: '@broadcast',
  NEWSLETTER: '@newsletter',
} as const;

export type WhatsAppJidDomain = (typeof JID_DOMAINS)[keyof typeof JID_DOMAINS];

/**
 * Known international country dialing rules used for double-prefix salvage
 * (e.g. +97196650... -> +96650...) and national formatting.
 */
export const COUNTRY_DIAL_RULES: readonly CountryDialRule[] = [
  { iso2: 'AE', dialCode: '971', minNationalDigits: 8, maxNationalDigits: 9 },
  { iso2: 'SA', dialCode: '966', minNationalDigits: 9, maxNationalDigits: 9 },
  { iso2: 'KW', dialCode: '965', minNationalDigits: 8, maxNationalDigits: 8 },
  { iso2: 'QA', dialCode: '974', minNationalDigits: 8, maxNationalDigits: 8 },
  { iso2: 'BH', dialCode: '973', minNationalDigits: 8, maxNationalDigits: 8 },
  { iso2: 'OM', dialCode: '968', minNationalDigits: 8, maxNationalDigits: 8 },
  { iso2: 'JO', dialCode: '962', minNationalDigits: 8, maxNationalDigits: 9 },
  { iso2: 'LB', dialCode: '961', minNationalDigits: 7, maxNationalDigits: 8 },
  { iso2: 'EG', dialCode: '20', minNationalDigits: 9, maxNationalDigits: 10 },
  { iso2: 'IN', dialCode: '91', minNationalDigits: 10, maxNationalDigits: 10 },
  { iso2: 'PK', dialCode: '92', minNationalDigits: 10, maxNationalDigits: 10 },
  { iso2: 'GB', dialCode: '44', minNationalDigits: 9, maxNationalDigits: 10 },
  { iso2: 'US', dialCode: '1', minNationalDigits: 10, maxNationalDigits: 10 },
  { iso2: 'FR', dialCode: '33', minNationalDigits: 9, maxNationalDigits: 9 },
  { iso2: 'DE', dialCode: '49', minNationalDigits: 10, maxNationalDigits: 11 },
  { iso2: 'RU', dialCode: '7', minNationalDigits: 10, maxNationalDigits: 10 },
  { iso2: 'CN', dialCode: '86', minNationalDigits: 11, maxNationalDigits: 11 },
  { iso2: 'PH', dialCode: '63', minNationalDigits: 10, maxNationalDigits: 10 },
  { iso2: 'NG', dialCode: '234', minNationalDigits: 10, maxNationalDigits: 10 },
  { iso2: 'KE', dialCode: '254', minNationalDigits: 9, maxNationalDigits: 9 },
] as const;

export const NON_UAE_DIAL_RULES: readonly CountryDialRule[] = COUNTRY_DIAL_RULES.filter(
  (rule) => rule.dialCode !== DEFAULT_COUNTRY_CODE
);
