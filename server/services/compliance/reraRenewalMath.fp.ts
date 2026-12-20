/**
 * reraRenewalMath.fp.ts — Pure FP module (AEG-046)
 *
 * RERA Decree 43 / 90-Day Renewal Notice & Rent Increase Calculator.
 * Stateless — no I/O, no side effects.
 *
 * Rules enforced:
 * - Landlord MUST give written notice ≥ 90 days before Ejari expiry.
 * - Rent increase slabs per RERA Rental Index tiers (0%, 5%, 10%, 15%, 20%).
 */

export type RentIncreaseSlab = 0 | 5 | 10 | 15 | 20;

export type RenewalNoticeResult = {
  ejariExpiryDate: string;
  noticeDeadlineDate: string;
  daysUntilDeadline: number;
  isWithinNoticeWindow: boolean;
  isLate: boolean;
};

export type RentIndexTier =
  | 'BELOW_10_PCT'
  | 'AT_11_TO_20_PCT'
  | 'AT_21_TO_30_PCT'
  | 'AT_31_TO_40_PCT'
  | 'ABOVE_40_PCT';

export type RentIncreaseResult = {
  currentRentAed: number;
  marketRentAed: number;
  pctBelowMarket: number;
  applicableSlab: RentIncreaseSlab;
  maxNewRentAed: number;
  increaseAmountAed: number;
};

const NOTICE_DAYS = 90;

/**
 * Calculate 90-day notice deadline for an Ejari contract.
 * Returns the notice deadline and whether the landlord is within the window.
 */
export function calculateNoticeDeadline(
  ejariExpiryDateStr: string,
  asOfDateStr?: string,
): RenewalNoticeResult {
  const expiryDate = new Date(ejariExpiryDateStr);
  const asOf = asOfDateStr ? new Date(asOfDateStr) : new Date(Date.now());

  const deadlineDate = new Date(expiryDate);
  deadlineDate.setDate(deadlineDate.getDate() - NOTICE_DAYS);

  const msPerDay = 1000 * 60 * 60 * 24;
  const daysUntilDeadline = Math.ceil(
    (deadlineDate.getTime() - asOf.getTime()) / msPerDay,
  );

  return {
    ejariExpiryDate: ejariExpiryDateStr,
    noticeDeadlineDate: deadlineDate.toISOString().slice(0, 10),
    daysUntilDeadline,
    isWithinNoticeWindow: daysUntilDeadline >= 0 && daysUntilDeadline <= NOTICE_DAYS,
    isLate: daysUntilDeadline < 0,
  };
}

/**
 * Determine the RERA Rental Index tier based on how far below market rent
 * the current rent is, and return the maximum applicable rent increase slab.
 *
 * RERA Decree 43 slabs:
 * - 0–10% below market → 0% increase
 * - 11–20% below market → max 5% increase
 * - 21–30% below market → max 10% increase
 * - 31–40% below market → max 15% increase
 * - >40% below market → max 20% increase
 */
export function calculateRentIncrease(
  currentRentAed: number,
  marketRentAed: number,
): RentIncreaseResult {
  const pctBelowMarket =
    marketRentAed > 0
      ? ((marketRentAed - currentRentAed) / marketRentAed) * 100
      : 0;

  let applicableSlab: RentIncreaseSlab = 0;
  if (pctBelowMarket > 40) applicableSlab = 20;
  else if (pctBelowMarket > 30) applicableSlab = 15;
  else if (pctBelowMarket > 20) applicableSlab = 10;
  else if (pctBelowMarket > 10) applicableSlab = 5;
  else applicableSlab = 0;

  const increaseAmountAed = parseFloat(
    ((currentRentAed * applicableSlab) / 100).toFixed(2),
  );
  const maxNewRentAed = parseFloat(
    (currentRentAed + increaseAmountAed).toFixed(2),
  );

  return {
    currentRentAed,
    marketRentAed,
    pctBelowMarket: parseFloat(pctBelowMarket.toFixed(2)),
    applicableSlab,
    maxNewRentAed,
    increaseAmountAed,
  };
}

/**
 * Map percentage below market to RERA Rental Index tier label.
 */
export function getRentIndexTier(pctBelowMarket: number): RentIndexTier {
  if (pctBelowMarket > 40) return 'ABOVE_40_PCT';
  if (pctBelowMarket > 30) return 'AT_31_TO_40_PCT';
  if (pctBelowMarket > 20) return 'AT_21_TO_30_PCT';
  if (pctBelowMarket > 10) return 'AT_11_TO_20_PCT';
  return 'BELOW_10_PCT';
}
