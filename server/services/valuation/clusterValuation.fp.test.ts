import { describe, it, expect } from 'vitest';
import { computeClusterValuation } from './clusterValuation.fp.js';

describe('computeClusterValuation', () => {
  it('computes avg rent/sqft, sale/sqft, and gross yield % for a DH2 cluster', () => {
    const summary = computeClusterValuation('Vardon', [
      { cluster: 'Vardon', transactionType: 'RENT', priceAed: 100000, areaSqFt: 1250, status: 'CLOSED' },
      { cluster: 'Vardon', transactionType: 'SALE', priceAed: 1250000, areaSqFt: 1250, status: 'CLOSED' },
      { cluster: 'Juniper', transactionType: 'RENT', priceAed: 90000, areaSqFt: 1200, status: 'ACTIVE' },
    ]);

    expect(summary.avgRentPerSqFt).toBe(80);
    expect(summary.avgSalePerSqFt).toBe(1000);
    expect(summary.grossYieldPct).toBe(8);
    expect(summary.rentSampleCount).toBe(1);
    expect(summary.saleSampleCount).toBe(1);
  });
});
