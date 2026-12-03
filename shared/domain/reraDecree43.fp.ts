/**
 * reraDecree43.fp.ts — Pure FP module (AEG-046)
 *
 * Canonical single source of truth for Dubai RERA Decree No. 43 of 2013
 * rent-increase slabs and Law 26/2007 90-day renewal notice deadlines.
 * Stateless — zero I/O, zero side effects.
 */

export type RentIncreaseSlab = 0 | 5 | 10 | 15 | 20;

export type RentIndexTier =
  | 'BELOW_10_PCT'
  | 'AT_11_TO_20_PCT'
  | 'AT_21_TO_30_PCT'
  | 'AT_31_TO_40_PCT'
  | 'ABOVE_40_PCT';

export interface RenewalNoticeResult {
  readonly ejariExpiryDate: string;
  readonly noticeDeadlineDate: string;
  readonly daysUntilDeadline: number;
  readonly isWithinNoticeWindow: boolean;
  readonly isLate: boolean;
}

export interface RentIncreaseResult {
  readonly currentRentAed: number;
  readonly marketRentAed: number;
  readonly pctBelowMarket: number;
  readonly applicableSlab: RentIncreaseSlab;
  readonly maxNewRentAed: number;
  readonly increaseAmountAed: number;
  readonly decreeClause: string;
}

export const RERA_RENEWAL_NOTICE_DAYS = 90;

function roundAed(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Map percentage below RERA Rental Index benchmark to tier label.
 */
export function getRentIndexTier(pctBelowMarket: number): RentIndexTier {
  if (pctBelowMarket > 40) return 'ABOVE_40_PCT';
  if (pctBelowMarket > 30) return 'AT_31_TO_40_PCT';
  if (pctBelowMarket > 20) return 'AT_21_TO_30_PCT';
  if (pctBelowMarket > 10) return 'AT_11_TO_20_PCT';
  return 'BELOW_10_PCT';
}

/**
 * Determine RERA Decree 43/2013 statutory clause & slab for a given variance %.
 */
export function resolveDecree43Slab(pctBelowMarket: number): {
  readonly slab: RentIncreaseSlab;
  readonly decreeClause: string;
} {
  if (pctBelowMarket > 40) {
    return {
      slab: 20,
      decreeClause: 'Decree 43/2013 Art. 1(d): Rent >40% below market allows maximum 20% increase',
    };
  }
  if (pctBelowMarket > 30) {
    return {
      slab: 15,
      decreeClause: 'Decree 43/2013 Art. 1(c): Rent 31-40% below market allows up to 15% increase',
    };
  }
  if (pctBelowMarket > 20) {
    return {
      slab: 10,
      decreeClause: 'Decree 43/2013 Art. 1(b): Rent 21-30% below market allows up to 10% increase',
    };
  }
  if (pctBelowMarket > 10) {
    return {
      slab: 5,
      decreeClause: 'Decree 43/2013 Art. 1(a): Rent 11-20% below market allows up to 5% increase',
    };
  }
  return {
    slab: 0,
    decreeClause: 'No increase permitted (current rent within 10% of market benchmark)',
  };
}

/**
 * Calculate maximum permitted rent increase per Dubai RERA Decree No. 43 of 2013:
 * - 0–10% below market -> 0% increase
 * - >10–20% below market -> max 5% increase
 * - >20–30% below market -> max 10% increase
 * - >30–40% below market -> max 15% increase
 * - >40% below market -> max 20% increase
 */
export function calculateRentIncrease(
  currentRentAed: number,
  marketRentAed: number
): RentIncreaseResult {
  const pctBelowMarket =
    marketRentAed > 0 ? ((marketRentAed - currentRentAed) / marketRentAed) * 100 : 0;

  const { slab: applicableSlab, decreeClause } = resolveDecree43Slab(pctBelowMarket);
  const increaseAmountAed = roundAed((currentRentAed * applicableSlab) / 100);
  const maxNewRentAed = roundAed(currentRentAed + increaseAmountAed);

  return {
    currentRentAed,
    marketRentAed,
    pctBelowMarket: roundAed(pctBelowMarket),
    applicableSlab,
    maxNewRentAed,
    increaseAmountAed,
    decreeClause,
  };
}

/**
 * Calculate mandatory 90-day written renewal notice deadline prior to Ejari expiry.
 */
export function calculateNoticeDeadline(
  ejariExpiryDateStr: string,
  asOfDateStr?: string
): RenewalNoticeResult {
  const expiryDate = new Date(ejariExpiryDateStr);
  const asOf = asOfDateStr ? new Date(asOfDateStr) : new Date();

  const deadlineDate = new Date(expiryDate);
  deadlineDate.setDate(deadlineDate.getDate() - RERA_RENEWAL_NOTICE_DAYS);

  const msPerDay = 1000 * 60 * 60 * 24;
  const daysUntilDeadline = Math.ceil((deadlineDate.getTime() - asOf.getTime()) / msPerDay);

  return {
    ejariExpiryDate: ejariExpiryDateStr,
    noticeDeadlineDate: deadlineDate.toISOString().slice(0, 10),
    daysUntilDeadline,
    isWithinNoticeWindow:
      daysUntilDeadline >= 0 && daysUntilDeadline <= RERA_RENEWAL_NOTICE_DAYS,
    isLate: daysUntilDeadline < 0,
  };
}
