import { describe, it, expect } from 'vitest';
import { calculateUaeTaxReserves } from './uaeTaxCalculator.fp.js';

describe('uaeTaxCalculator.fp — UAE 5% VAT & 9% Corporate Tax Reserves', () => {
  it('computes 5% VAT and 9% corporate tax reserves accurately', () => {
    expect(calculateUaeTaxReserves(100_000)).toEqual({
      grossAed: 100_000,
      vat5PctAed: 5_000,
      corpTax9PctAed: 9_000,
      netAfterReservesAed: 86_000,
    });
  });
});
