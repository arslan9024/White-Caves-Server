/**
 * ebitdaCalculator.test.ts — Floor 10 EBITDA Unit Tests (EBITDA-05)
 */

import { describe, expect, it } from 'vitest';
import {
  calculateEbitda,
  calculateUaeCorporateTax,
  evaluateEbitdaGovernanceGuardrail,
  stripVatFromGrossAed,
} from '../services/compliance/ebitdaCalculator.fp.js';

describe('Floor 10 EBITDA Enforcement Engine (ebitdaCalculator.fp)', () => {
  it('excludes 5% FTA VAT from gross commission revenue', () => {
    const { netExclVatAed, vatAmountAed } = stripVatFromGrossAed(105_000);
    expect(netExclVatAed).toBe(100_000);
    expect(vatAmountAed).toBe(5_000);
  });

  it('reconciles Top-Down (Revenue - Splits - OPEX) with Bottom-Up (NetIncome + I + T + D + A)', () => {
    const report = calculateEbitda({
      periodStartIso: '2026-01-01',
      periodEndIso: '2026-12-31',
      division: 'ALL',
      grossCommissionExclVat: 1_200_000,
      directAgentSplits: 480_000,
      operatingExpenses: 220_000,
      depreciation: 25_000,
      amortization: 15_000,
      interestExpense: 10_000,
    });

    // Top-Down: 1,200,000 - 480,000 - 220,000 = 500,000
    expect(report.ebitda).toBe(500_000);
    expect(report.reconciled).toBe(true);
    expect(report.bottomUpEbitdaCheck).toBe(500_000);
    // EBT = 500,000 - 25,000 - 15,000 - 10,000 = 450,000
    // Tax = 9% of (450,000 - 375,000) = 6,750
    expect(report.uaeCorporateTaxProvision).toBe(6_750);
    expect(report.netIncome).toBe(443_250);
  });

  it('applies UAE 9% Corporate Tax only above AED 375,000 threshold', () => {
    expect(calculateUaeCorporateTax(0)).toBe(0);
    expect(calculateUaeCorporateTax(375_000)).toBe(0);
    expect(calculateUaeCorporateTax(475_000)).toBe(9_000);
  });

  it('triggers Floor 10 & Floor 12 margin breach alerts for WARNING and CRITICAL thresholds', () => {
    const healthy = evaluateEbitdaGovernanceGuardrail(32.5);
    expect(healthy.status).toBe('HEALTHY');
    expect(healthy.alerts).toHaveLength(0);

    const warning = evaluateEbitdaGovernanceGuardrail(22);
    expect(warning.status).toBe('WARNING');
    expect(warning.alerts.some((a) => a.floor === 'FLOOR_10_FINANCE_TAX')).toBe(true);

    const critical = evaluateEbitdaGovernanceGuardrail(12);
    expect(critical.status).toBe('CRITICAL');
    expect(critical.alerts.some((a) => a.floor === 'FLOOR_10_FINANCE_TAX')).toBe(true);
    expect(critical.alerts.some((a) => a.floor === 'FLOOR_12_EXECUTIVE_GOVERNANCE')).toBe(true);
  });
});
