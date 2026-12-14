// server/domains/finance/finance.oop.ts (< 350 lines | AEG-042 & AEG-046)
export interface VatInvoiceSnapshot {
  readonly invoiceId: string;
  readonly dealId: string;
  readonly netFeeFils: bigint;
  readonly vat5PercentFils: bigint;
  readonly grossTotalFils: bigint;
  readonly paymentCleared: boolean;
}

export class VatInvoiceAggregate {
  private state: VatInvoiceSnapshot;

  constructor(invoiceId: string, dealId: string, netFeeAed: number) {
    if (!Number.isFinite(netFeeAed) || netFeeAed < 0) {
      throw new Error(`FINANCE_ERR:INVALID_NET_FEE_${netFeeAed}`);
    }
    const netFils = BigInt(Math.round(netFeeAed * 100));
    const vatFils = (netFils * 5n) / 100n;
    this.state = Object.freeze({
      invoiceId,
      dealId,
      netFeeFils: netFils,
      vat5PercentFils: vatFils,
      grossTotalFils: netFils + vatFils,
      paymentCleared: false,
    });
  }

  public get snapshot(): Readonly<VatInvoiceSnapshot> {
    return this.state;
  }

  public markPaymentCleared(receivedFils: bigint): Readonly<VatInvoiceSnapshot> {
    if (receivedFils < this.state.grossTotalFils) {
      throw new Error('FINANCE_ERR:UNDERPAYMENT_BLOCKS_DEAL_CLOSE');
    }
    this.state = Object.freeze({ ...this.state, paymentCleared: true });
    return this.state;
  }
}
