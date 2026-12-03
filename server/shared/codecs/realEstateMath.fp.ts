/**
 * Real Estate Financial Calculations (Pure FP)
 * Zero side effects, deterministic math for UAE real estate transactions.
 */

export interface PdcChequeScheduleItem {
  readonly chequeNumber: number;
  readonly dueDateOffsetMonths: number;
  readonly amountAed: number;
  readonly percentage: number;
}

/**
 * Calculates equal PDC splits with exact rounding preservation.
 */
export function calculatePdcChequeSchedule(
  annualRentAed: number,
  chequesCount: number = 4
): PdcChequeScheduleItem[] {
  const validCheques = Math.max(1, Math.min(12, Math.floor(chequesCount)));
  const baseAmount = Math.floor(annualRentAed / validCheques);
  const remainder = annualRentAed - baseAmount * validCheques;
  const monthInterval = 12 / validCheques;

  return Array.from({ length: validCheques }, (_: any, idx: any) => {
    // Add remainder to first cheque to maintain exact total balance
    const amountAed = idx === 0 ? baseAmount + remainder : baseAmount;
    return {
      chequeNumber: idx + 1,
      dueDateOffsetMonths: Math.round(idx * monthInterval),
      amountAed,
      percentage: Number(((amountAed / annualRentAed) * 100).toFixed(2)),
    };
  });
}

/**
 * Calculates standard UAE commission & co-broke split.
 * Rental standard: 5% of annual rent (minimum 5,000 AED) split 50/50 between listing agent and tenant agent.
 * Sales standard: 2% of transaction price split 50/50.
 */
export function calculateCommissionSplit(params: {
  transactionType: 'RENT' | 'SALE';
  grossAmountAed: number;
  commissionRatePercent?: number;
  coBrokeSplitPercent?: number; // default 50%
}) {
  const { transactionType, grossAmountAed } = params;
  const defaultRate = transactionType === 'RENT' ? 5 : 2;
  const rate = params.commissionRatePercent ?? defaultRate;
  const splitPct = params.coBrokeSplitPercent ?? 50;

  const grossCommission = (grossAmountAed * rate) / 100;
  const ourShareAed = (grossCommission * splitPct) / 100;
  const partnerShareAed = grossCommission - ourShareAed;

  // UAE 5% VAT on service fee
  const vatAed = (grossCommission * 5) / 100;
  const totalWithVatAed = grossCommission + vatAed;

  return {
    grossCommissionAed: grossCommission,
    ourShareAed,
    partnerShareAed,
    vatAed,
    totalWithVatAed,
  };
}

/**
 * Calculates Gross and Net Rental Yield (ROI)
 */
export function calculateRentalYield(params: {
  purchasePriceAed: number;
  annualRentAed: number;
  serviceChargesAnnualAed?: number;
}) {
  const { purchasePriceAed, annualRentAed, serviceChargesAnnualAed = 0 } = params;
  if (purchasePriceAed <= 0) return { grossYieldPercent: 0, netYieldPercent: 0 };

  const grossYieldPercent = Number(((annualRentAed / purchasePriceAed) * 100).toFixed(2));
  const netRent = Math.max(0, annualRentAed - serviceChargesAnnualAed);
  const netYieldPercent = Number(((netRent / purchasePriceAed) * 100).toFixed(2));

  return {
    grossYieldPercent,
    netYieldPercent,
    netAnnualIncomeAed: netRent,
  };
}
