import { describe, it, expect } from 'vitest';
import { VatInvoiceAggregate } from './finance.oop';

describe('VatInvoiceAggregate', () => {
  it('calculates exact BigInt fils 5% UAE VAT and blocks underpayment', () => {
    const inv = new VatInvoiceAggregate('INV-1', 'DEAL-1', 10000);
    expect(inv.snapshot.netFeeFils).toBe(1_000_000n);
    expect(inv.snapshot.vat5PercentFils).toBe(50_000n);
    expect(inv.snapshot.grossTotalFils).toBe(1_050_000n);

    expect(() => inv.markPaymentCleared(1_049_999n)).toThrow(/UNDERPAYMENT_BLOCKS_DEAL_CLOSE/);
    expect(inv.markPaymentCleared(1_050_000n).paymentCleared).toBe(true);
  });
});
