/**
 * vatInvoice.fp.ts — Pure FP module (AEG-046)
 *
 * FTA-Compliant 5% UAE VAT Tax Invoice calculations.
 * Stateless math + formatting — no I/O, no side effects.
 *
 * White Caves TRN: Referenced from env/config in vatInvoice.service.ts.
 */

export type InvoiceLineItem = {
  description: string;
  amountAed: number;
  vatApplicable: boolean;
};

export type VatInvoiceCalculation = {
  subtotalAed: number;
  vatableAmountAed: number;
  vatAmountAed: number;
  totalAed: number;
  vatRatePct: number;
  lineItems: InvoiceLineItem[];
};

export type ZohoBooksExportRow = {
  InvoiceNumber: string;
  CustomerName: string;
  InvoiceDate: string;
  DueDate: string;
  ItemDescription: string;
  ItemQuantity: number;
  ItemRate: number;
  TaxName: string;
  TaxRate: number;
  Total: number;
};

export type PaymentMethodType = 'BANK_TRANSFER' | 'CHEQUE' | 'CASH';

export type PaymentReceiptPayload = {
  receiptId: string;
  invoiceNumber: string;
  companyTrnNumber: string;
  payerName: string;
  amountPaidAed: number;
  vatAmountAed: number;
  paymentMethod: PaymentMethodType;
  paymentReference: string;
  issuedAtIso: string;
};

const UAE_VAT_RATE = 0.05;

/**
 * Calculate 5% UAE VAT across line items.
 * Only vatApplicable lines are subject to VAT.
 */
export function calculateVat(
  lineItems: InvoiceLineItem[],
): VatInvoiceCalculation {
  const subtotalAed = lineItems.reduce((sum, l) => sum + l.amountAed, 0);
  const vatableAmountAed = lineItems
    .filter((l) => l.vatApplicable)
    .reduce((sum, l) => sum + l.amountAed, 0);
  const vatAmountAed = parseFloat((vatableAmountAed * UAE_VAT_RATE).toFixed(2));
  const totalAed = parseFloat((subtotalAed + vatAmountAed).toFixed(2));

  return {
    subtotalAed,
    vatableAmountAed,
    vatAmountAed,
    totalAed,
    vatRatePct: UAE_VAT_RATE * 100,
    lineItems,
  };
}

/**
 * Format a VAT invoice calculation as a human-readable AED string.
 */
export function formatAed(amount: number): string {
  return `AED ${amount.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Generate sequential invoice number with prefix WC- and zero-padded sequence.
 */
export function generateInvoiceNumber(sequence: number): string {
  return `WC-${String(sequence).padStart(5, '0')}`;
}

/**
 * Build Zoho Books CSV export rows from invoice data.
 */
export function buildZohoBooksExport(
  invoiceNumber: string,
  customerName: string,
  invoiceDate: string,
  dueDays: number,
  calc: VatInvoiceCalculation,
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
    TaxRate: item.vatApplicable ? 5 : 0,
    Total: item.vatApplicable
      ? parseFloat((item.amountAed * 1.05).toFixed(2))
      : item.amountAed,
  }));
}

/**
 * Generate sequential FTA Payment Receipt payload bound to a Tax Invoice and Company TRN.
 */
export function buildPaymentReceiptPayload(input: {
  sequence: number;
  invoiceNumber: string;
  companyTrnNumber: string;
  payerName: string;
  calc: VatInvoiceCalculation;
  paymentMethod: PaymentMethodType;
  paymentReference: string;
  issuedAtIso?: string;
}): PaymentReceiptPayload {
  return {
    receiptId: `WCR-${String(input.sequence).padStart(5, '0')}`,
    invoiceNumber: input.invoiceNumber,
    companyTrnNumber: input.companyTrnNumber,
    payerName: input.payerName,
    amountPaidAed: input.calc.totalAed,
    vatAmountAed: input.calc.vatAmountAed,
    paymentMethod: input.paymentMethod,
    paymentReference: input.paymentReference,
    issuedAtIso: input.issuedAtIso ?? new Date(Date.now()).toISOString(),
  };
}
