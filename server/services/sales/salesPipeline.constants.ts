/**
 * salesPipeline.constants.ts — AEGIS V6.0 Single Source of Truth Constants
 *
 * Dubai Land Department (DLD) & UAE FTA statutory rates for Off-Plan & Secondary Sales.
 */

export const DUBAI_SALES_STATUTORY_RATES = {
  DLD_TRANSFER_FEE_PCT: 0.04,
  MOU_DEPOSIT_PCT: 0.1,
  STANDARD_SALES_COMMISSION_PCT: 0.02,
  UAE_VAT_PCT: 0.05,
  TRUSTEE_FEE_THRESHOLD_AED: 500000,
  TRUSTEE_FEE_HIGH_AED: 4000,
  TRUSTEE_FEE_LOW_AED: 2000,
} as const;
