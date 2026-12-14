// server/services/finance/dealCashPayroll.fp.test.ts
import { describe, expect, it } from 'vitest';
import {
  aggregateFtaVat201Summary,
  buildWpsSifRecords,
  computeCommissionAndVatFils,
  evaluateFullDealClosingGate,
} from './dealCashPayroll.fp';

describe('dealCashPayroll.fp', () => {
  it('computes 5% UAE VAT and agent split in integer fils', () => {
    const res = computeCommissionAndVatFils(1_000_000, 6000); // AED 10,000, 60% split
    expect(res.vatFils).toBe(50_000);
    expect(res.totalInvoiceFils).toBe(1_050_000);
    expect(res.agentPayoutFils).toBe(600_000);
    expect(res.companyRetainedFils).toBe(400_000);
  });

  it('gates deal closing on DLD forms, PDC/escrow, Zoho invoice, and cleared receipt', () => {
    const blocked = evaluateFullDealClosingGate({
      dealId: 'D-1',
      dealType: 'LEASE',
      signedForms: ['FORM_A', 'FORM_B', 'TENANCY'],
      pdcOrEscrowVerified: true,
      zohoInvoiceIssued: true,
      zohoReceiptCleared: false,
    });
    expect(blocked.readyToClose).toBe(false);
    expect(blocked.blockers).toContain('MISSING_EJARI');
    expect(blocked.blockers).toContain('ZOHO_CLIENT_RECEIPT_NOT_CLEARED');

    const ready = evaluateFullDealClosingGate({
      dealId: 'D-1',
      dealType: 'SALE',
      signedForms: ['FORM_A', 'FORM_B', 'FORM_F', 'TITLE_DEED'],
      pdcOrEscrowVerified: true,
      zohoInvoiceIssued: true,
      zohoReceiptCleared: true,
    });
    expect(ready.readyToClose).toBe(true);
    expect(ready.blockers).toHaveLength(0);
  });

  it('formats UAE MOHRE WPS .SIF EDR and SCR rows and aggregates FTA VAT-201', () => {
    const wps = buildWpsSifRecords('2026-12', [
      {
        laborCardId: 'LC123456',
        routingCode: 'ALANSARI',
        iban: 'AE070331234567890123456',
        payStartDateIso: '2026-12-01',
        payEndDateIso: '2026-12-31',
        fixedSalaryFils: 500_000,
        clearedCommissionFils: 600_000,
      },
    ]);
    expect(wps.totalPayrollFils).toBe(1_100_000);
    expect(wps.lines[0]).toContain('EDR,LC123456,ALANSARI');
    expect(wps.lines[1]).toBe('SCR,2026-12,1,11000.00,AED');

    const vat = aggregateFtaVat201Summary(
      '2026-10-01',
      '2026-12-31',
      [{ invoiceId: 'I1', subtotalFils: 1_000_000, vatFils: 50_000, issuedAtIso: '2026-12-01' }],
      [{ billId: 'B1', subtotalFils: 200_000, vatFils: 10_000, issuedAtIso: '2026-12-05' }],
    );
    expect(vat.netVatPayableFils).toBe(40_000);
  });
});
