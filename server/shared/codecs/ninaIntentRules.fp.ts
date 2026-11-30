/**
 * Nina A2A Co-Broking Intent Rules (Pure FP)
 * Standard: AEGIS V5.0 pure functional programming (zero side effects, deterministic)
 *
 * 8-Case Matrix:
 *   Domain (LEASING | SALE) x Direction (ASKING | PROVIDING) x Role (TENANT | LANDLORD | BUYER | SELLER)
 */

export type CoBrokDomain = 'LEASING' | 'SALE';
export type CoBrokDirection = 'ASKING' | 'PROVIDING';
export type CoBrokRole = 'TENANT' | 'LANDLORD' | 'BUYER' | 'SELLER';

export interface CoBrokIntentMatch {
  readonly caseId: number;
  readonly domain: CoBrokDomain;
  readonly direction: CoBrokDirection;
  readonly role: CoBrokRole;
  readonly label: string;
  readonly reraFormRequired: 'FORM_A' | 'FORM_B' | 'FORM_I' | null;
  readonly commissionSplitPercent: number; // e.g. 50%
}

export const NINA_8_CASES: Readonly<Record<number, CoBrokIntentMatch>> = {
  1: {
    caseId: 1,
    domain: 'LEASING',
    direction: 'ASKING',
    role: 'TENANT',
    label: 'Leasing Inquirer (Looking for rental property for tenant)',
    reraFormRequired: 'FORM_I',
    commissionSplitPercent: 50,
  },
  2: {
    caseId: 2,
    domain: 'LEASING',
    direction: 'PROVIDING',
    role: 'LANDLORD',
    label: 'Direct Landlord / Landlord Rep (Offering rental listing)',
    reraFormRequired: 'FORM_A',
    commissionSplitPercent: 50,
  },
  3: {
    caseId: 3,
    domain: 'LEASING',
    direction: 'PROVIDING',
    role: 'TENANT',
    label: 'Sublease / Relocation Agent offering tenant client',
    reraFormRequired: 'FORM_I',
    commissionSplitPercent: 50,
  },
  4: {
    caseId: 4,
    domain: 'LEASING',
    direction: 'ASKING',
    role: 'LANDLORD',
    label: 'Seeking Landlord unit for registered direct tenant',
    reraFormRequired: 'FORM_B',
    commissionSplitPercent: 50,
  },
  5: {
    caseId: 5,
    domain: 'SALE',
    direction: 'ASKING',
    role: 'BUYER',
    label: 'Sales Co-Broker (Looking for secondary/off-plan unit for direct buyer)',
    reraFormRequired: 'FORM_I',
    commissionSplitPercent: 50,
  },
  6: {
    caseId: 6,
    domain: 'SALE',
    direction: 'PROVIDING',
    role: 'SELLER',
    label: 'Direct Seller / Seller Rep (Offering villa/townhouse for sale)',
    reraFormRequired: 'FORM_A',
    commissionSplitPercent: 50,
  },
  7: {
    caseId: 7,
    domain: 'SALE',
    direction: 'PROVIDING',
    role: 'BUYER',
    label: 'Co-Broker offering qualified pre-approved buyer',
    reraFormRequired: 'FORM_I',
    commissionSplitPercent: 50,
  },
  8: {
    caseId: 8,
    domain: 'SALE',
    direction: 'ASKING',
    role: 'SELLER',
    label: 'Seeking direct seller inventory for waiting investor pool',
    reraFormRequired: 'FORM_B',
    commissionSplitPercent: 50,
  },
} as const;

/**
 * Pure classifier: maps natural language text or message tokens to one of the 8 canonical cases.
 */
export function classifyNinaIntent(text: string): CoBrokIntentMatch {
  const lower = text.toLowerCase();

  // Detect domain
  const isSale =
    lower.includes('sale') ||
    lower.includes('selling') ||
    lower.includes('buy') ||
    lower.includes('buyer') ||
    lower.includes('purchase') ||
    lower.includes('investor');

  const isLease =
    lower.includes('rent') ||
    lower.includes('lease') ||
    lower.includes('leasing') ||
    lower.includes('tenant') ||
    lower.includes('cheque') ||
    lower.includes('cheques');

  const domain: CoBrokDomain = isSale && !isLease ? 'SALE' : 'LEASING';

  // Detect direction & role
  const isAsking =
    lower.includes('looking for') ||
    lower.includes('need') ||
    lower.includes('do you have') ||
    lower.includes('any available') ||
    lower.includes('client wants') ||
    lower.includes('inquiry') ||
    lower.includes('searching');

  if (domain === 'LEASING') {
    if (isAsking) {
      return lower.includes('landlord') ? NINA_8_CASES[4] : NINA_8_CASES[1];
    } else {
      return lower.includes('tenant') ? NINA_8_CASES[3] : NINA_8_CASES[2];
    }
  } else {
    if (isAsking) {
      return lower.includes('seller') ? NINA_8_CASES[8] : NINA_8_CASES[5];
    } else {
      return lower.includes('buyer') ? NINA_8_CASES[7] : NINA_8_CASES[6];
    }
  }
}
