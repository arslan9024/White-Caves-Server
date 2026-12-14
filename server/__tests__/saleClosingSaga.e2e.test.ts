import { describe, it, expect } from 'vitest';
import { DealAggregate } from '../domains/deal/deal.oop';
import { DealClosingSaga } from '../domains/deal/deal.saga.oop';
import { VatInvoiceAggregate } from '../domains/finance/finance.oop';
import { assertTrakheesiPermitValid } from '../domains/tenancy/reraCalc.fp';

describe('Dual-Track Sale Closing Saga E2E', () => {
  it('completes a full Sale Track deal with Trakheesi, Form A/B/F, and 5% VAT clearance', async () => {
    assertTrakheesiPermitValid('712345678');

    const deal = new DealAggregate('DEAL-E2E-1', 'SALE');
    const invoice = new VatInvoiceAggregate('INV-E2E-1', 'DEAL-E2E-1', 50000);
    const saga = new DealClosingSaga();

    await saga.run([
      {
        name: 'sign-forms',
        execute: async () => {
          deal.approveStep('FORM_A');
          deal.approveStep('FORM_B');
          deal.approveStep('FORM_F_SELLER');
          deal.approveStep('FORM_F_BUYER');
        },
        compensate: async () => {},
      },
      {
        name: 'clear-vat',
        execute: async () => {
          invoice.markPaymentCleared(invoice.snapshot.grossTotalFils);
          deal.approveStep('VAT_CLEARED');
        },
        compensate: async () => {},
      },
      {
        name: 'complete-deal',
        execute: async () => {
          deal.completeDeal();
        },
        compensate: async () => {},
      },
    ]);

    expect(deal.snapshot.status).toBe('COMPLETED');
    expect(invoice.snapshot.paymentCleared).toBe(true);
  });
});
