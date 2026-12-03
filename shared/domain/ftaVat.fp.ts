/**
 * ftaVat.fp.ts — Pure FP module (AEG-046)
 *
 * Canonical single source of truth for UAE Federal Tax Authority (FTA)
 * 5% Value Added Tax (Decree-Law No. 8 of 2017) & invoice math.
 * Stateless — zero I/O, zero side effects.
 */

export const UAE_VAT_RATE_DECIMAL = 0.05;
export const UAE_VAT_RATE_PERCENT = 5;

export interface InvoiceLineItem {
  readonly description: string;
  readonly amountAed: number;
  readonly vatApplicable: boolean;
}

export interface VatInvoiceCalculation {
  readonly subtotalAed: number;
  readonly vatableAmountAed: number;
  readonly vatAmountAed: number;
  readonly totalAed: number;
  readonly vatRatePct: number;
  readonly lineItems: InvoiceLineItem[];
}

export interface ZohoBooksExportRow {
  readonly InvoiceNumber: string;
  readonly CustomerName: string;
  readonly InvoiceDate: string;
  readonly DueDate: string;
  readonly ItemDescription: string;
  readonly ItemQuantity: number;
  readonly ItemRate: number;
  readonly TaxName: string;
  readonly TaxRate: number;
  readonly Total: number;
}

export function roundFils(amountAed: number): number {
  return Math.round(amountAed * 100) / 100;
}

/**
 * Compute 5% FTA VAT amount for a single net AED amount (0 if exempt).
 */
export function calculateVatAmount(netAmountAed: number, isExempt = false): number {
  if (isExempt || netAmountAed <= 0) return 0;
  return roundFils(netAmountAed * UAE_VAT_RATE_DECIMAL);
}

/**
 * Compute net + 5% VAT + gross breakdown for a single amount.
 */
export function calculateVatBreakdown(
  netAmountAed: number,
  isExempt = false
): {
  readonly netAed: number;
  readonly vatAed: number;
  readonly grossAed: number;
  readonly vatRatePct: number;
} {
  const netAed = roundFils(Math.max(0, netAmountAed));
  const vatAed = calculateVatAmount(netAed, isExempt);
  return {
    netAed,
    vatAed,
    grossAed: roundFils(netAed + vatAed),
    vatRatePct: isExempt ? 0 : UAE_VAT_RATE_PERCENT,
  };
}

/**
 * Calculate 5% UAE VAT across line items (only vatApplicable lines attract VAT).
 */
export function calculateVat(lineItems: InvoiceLineItem[]): VatInvoiceCalculation {
  const subtotalAed = roundFils(
    lineItems.reduce((sum, item) => sum + item.amountAed, 0)
  );
  const vatableAmountAed = roundFils(
    lineItems.filter((item) => item.vatApplicable).reduce((sum, item) => sum + item.amountAed, 0)
  );
  const vatAmountAed = calculateVatAmount(vatableAmountAed, false);
  const totalAed = roundFils(subtotalAed + vatAmountAed);

  return {
    subtotalAed,
    vatableAmountAed,
    vatAmountAed,
    totalAed,
    vatRatePct: UAE_VAT_RATE_PERCENT,
    lineItems,
  };
}

/**
 * Format an AED amount as `AED 1,234.56`.
 */
export function formatAed(amount: number): string {
  return `AED ${amount.toLocaleString('en-AE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Generate sequential invoice number `WC-00001`.
 */
export function generateInvoiceNumber(sequence: number): string {
  return `WC-${String(sequence).padStart(5, '0')}`;
}

/**
 * Build Zoho Books CSV export rows from a calculated VAT invoice.
 */
export function buildZohoBooksExport(
  invoiceNumber: string,
  customerName: string,
  invoiceDate: string,
  dueDays: number,
  calc: VatInvoiceCalculation
): ZohoBooksExportRow[] {
  const dueDate = new Date(invoiceDate);
  dueDate.setDate(dueDate.getDate() + dueDays);
  const dueDateStr = dueDate.toISOString().slice(0, 10);

  return calc.lineItems.map((item) => ({
    InvoiceNumber: invoiceNumber,
    CustomerName: customerName,
    InvoiceDate: invoiceDate,
    DueDate: dueDateStr,
    ItemDescription: item.description,
    ItemQuantity: 1,
    ItemRate: item.amountAed,
    TaxName: item.vatApplicable ? 'UAE VAT 5%' : 'Exempt',
    TaxRate: item.vatApplicable ? UAE_VAT_RATE_PERCENT : 0,
    Total: item.vatApplicable
      ? roundFils(item.amountAed * (1 + UAE_VAT_RATE_DECIMAL))
      : item.amountAed,
  }));
}
