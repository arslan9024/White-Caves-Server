// server/domains/tenancy/reraCalc.fp.ts (< 350 lines | GAP-02 & GAP-05)
export function assertTrakheesiPermitValid(permitNumber: string | null | undefined): void {
  if (!permitNumber || !/^\d{6,12}$/.test(permitNumber.trim())) {
    throw new Error('RERA_ERR:INVALID_OR_MISSING_TRAKHEESI_PERMIT');
  }
}

/** Dubai Decree No. 43 of 2013 RERA Rent Increase Cap Calculator. */
export function maxAllowedRentIncreasePercent(
  currentRentAed: number,
  reraIndexAvgAed: number
): number {
  if (currentRentAed <= 0 || reraIndexAvgAed <= 0) {
    throw new Error('RERA_ERR:INVALID_RENT_OR_INDEX');
  }
  const shortfallPct = ((reraIndexAvgAed - currentRentAed) / reraIndexAvgAed) * 100;
  if (shortfallPct <= 10) return 0;
  if (shortfallPct <= 20) return 5;
  if (shortfallPct <= 30) return 10;
  if (shortfallPct <= 40) return 15;
  return 20;
}
