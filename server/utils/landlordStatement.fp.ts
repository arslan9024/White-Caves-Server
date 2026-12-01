/**
 * Pure FP Landlord Net Yield & 5% UAE VAT Fee Statement (Fix 57)
 * Zero I/O imports (AEG-046).
 */

export interface LandlordStatementInput {
  annualRentAed: number;
  managementFeePercent: number;
  serviceChargesAed: number;
  maintenanceDeductionsAed: number;
  propertyValueAed?: number;
}

export interface LandlordStatementResult {
  grossRentAed: number;
  managementFeeAed: number;
  vatOnFeeAed: number;
  totalFeeWithVatAed: number;
  serviceChargesAed: number;
  maintenanceDeductionsAed: number;
  netPayoutAed: number;
  netYieldPercent: number | null;
}

const UAE_VAT_RATE = 0.05;

export function computeLandlordStatement(input: LandlordStatementInput): LandlordStatementResult {
  const gross = Math.max(0, input.annualRentAed);
  const fee = Number(((gross * input.managementFeePercent) / 100).toFixed(2));
  const vat = Number((fee * UAE_VAT_RATE).toFixed(2));
  const totalFee = Number((fee + vat).toFixed(2));
  const net = Number(
    (gross - totalFee - Math.max(0, input.serviceChargesAed) - Math.max(0, input.maintenanceDeductionsAed)).toFixed(2)
  );
  const netYieldPercent =
    input.propertyValueAed && input.propertyValueAed > 0
      ? Number(((net / input.propertyValueAed) * 100).toFixed(2))
      : null;

  return {
    grossRentAed: gross,
    managementFeeAed: fee,
    vatOnFeeAed: vat,
    totalFeeWithVatAed: totalFee,
    serviceChargesAed: Math.max(0, input.serviceChargesAed),
    maintenanceDeductionsAed: Math.max(0, input.maintenanceDeductionsAed),
    netPayoutAed: net,
    netYieldPercent,
  };
}
