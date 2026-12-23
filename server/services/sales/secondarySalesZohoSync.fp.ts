export interface ZohoVatClearanceInput {
  readonly dealNumber: string;
  readonly commissionAed: number;
  readonly zohoInvoiceId?: string | null;
  readonly paidInFull: boolean;
}

export interface ZohoVatClearanceResult {
  readonly ok: boolean;
  readonly status: 'CLEARED' | 'PENDING_PAYMENT' | 'INVALID_COMMISSION';
  readonly data?: {
    readonly dealNumber: string;
    readonly commissionAed: number;
    readonly vat5PctAed: number;
    readonly corporateTax9PctReserveAed: number;
    readonly netCommissionAed: number;
    readonly zohoInvoiceId: string | null;
  };
  readonly error?: string;
}

const UAE_VAT_RATE = 0.05;
const UAE_CORP_TAX_RESERVE_RATE = 0.09;

export function evaluateZohoVatClearance(input: ZohoVatClearanceInput): ZohoVatClearanceResult {
  if (!Number.isFinite(input.commissionAed) || input.commissionAed <= 0) {
    return { ok: false, status: 'INVALID_COMMISSION', error: 'Commission must be a positive number' };
  }
  const vat5PctAed = Number((input.commissionAed * UAE_VAT_RATE).toFixed(2));
  const corporateTax9PctReserveAed = Number((input.commissionAed * UAE_CORP_TAX_RESERVE_RATE).toFixed(2));
  const netCommissionAed = Number((input.commissionAed - corporateTax9PctReserveAed).toFixed(2));

  if (!input.paidInFull || !input.zohoInvoiceId) {
    return {
      ok: false,
      status: 'PENDING_PAYMENT',
      data: {
        dealNumber: input.dealNumber,
        commissionAed: input.commissionAed,
        vat5PctAed,
        corporateTax9PctReserveAed,
        netCommissionAed,
        zohoInvoiceId: input.zohoInvoiceId ?? null,
      },
      error: 'Zoho invoice payment and ID required for Stage 7 clearance',
    };
  }

  return {
    ok: true,
    status: 'CLEARED',
    data: {
      dealNumber: input.dealNumber,
      commissionAed: input.commissionAed,
      vat5PctAed,
      corporateTax9PctReserveAed,
      netCommissionAed,
      zohoInvoiceId: input.zohoInvoiceId,
    },
  };
}
