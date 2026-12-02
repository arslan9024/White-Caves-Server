import { describe, it, expect } from 'vitest';
import { calculateVat } from './vatInvoice.fp';

describe('vatInvoice.fp (FTA 5% UAE VAT)', () => {
  it('calculates exact 5% VAT only on vatable line items without float drift', () => {
    const result = calculateVat([
      { description: 'Agency Commission', amountAed: 10000.55, vatApplicable: true },
      { description: 'DLD Registration Fee (Exempt)', amountAed: 4000, vatApplicable: false },
    ]);

    expect(result.subtotalAed).toBeCloseTo(14000.55, 2);
    expect(result.vatableAmountAed).toBeCloseTo(10000.55, 2);
    expect(result.vatAmountAed).toBe(500.03);
    expect(result.totalAed).toBe(14500.58);
    expect(result.vatRatePct).toBe(5);
  });

  it('returns zero VAT when no items are vatable', () => {
    const result = calculateVat([
      { description: 'Security Deposit', amountAed: 5000, vatApplicable: false },
    ]);
    expect(result.vatAmountAed).toBe(0);
    expect(result.totalAed).toBe(5000);
  });
});
