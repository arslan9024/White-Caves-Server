export const UAE_VAT_RATE = 0.05;
export const UAE_CORP_TAX_RATE = 0.09;

export function calculateUaeTaxReserves(grossCommissionAed: number): {
  grossAed: number;
  vat5PctAed: number;
  corpTax9PctAed: number;
  netAfterReservesAed: number;
} {
  const grossAed = Math.max(0, Number(grossCommissionAed) || 0);
  const vat5PctAed = Number((grossAed * UAE_VAT_RATE).toFixed(2));
  const corpTax9PctAed = Number((grossAed * UAE_CORP_TAX_RATE).toFixed(2));
  const netAfterReservesAed = Number((grossAed - vat5PctAed - corpTax9PctAed).toFixed(2));
  return { grossAed, vat5PctAed, corpTax9PctAed, netAfterReservesAed };
}
