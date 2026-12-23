/**
 * ebitdaCalculator.fp.ts — Pure FP EBITDA & UAE Corporate Tax Engine (EBITDA-02)
 *
 * Zero side effects, zero database imports.
 * Uses integer fils-safe rounding (1 AED = 100 fils) to prevent floating-point drift.
 */

import {
  EBITDA_HEALTH_THRESHOLDS,
  UAE_CORPORATE_TAX_RATE,
  UAE_CORPORATE_TAX_THRESHOLD_AED,
  UAE_STANDARD_VAT_RATE,
  type DepartmentalEbitdaBreakdown,
  type EbitdaDivision,
  type EbitdaGovernanceAlert,
  type EbitdaHealthStatus,
  type EbitdaInputPeriod,
  type EbitdaReport,
} from '../../../shared/contracts/ebitda.types.js';

export function toFils(aed: number): number {
  if (!Number.isFinite(aed)) return 0;
  return Math.round(aed * 100);
}

export function fromFils(fils: number): number {
  if (!Number.isFinite(fils)) return 0;
  return Math.round(fils) / 100;
}

/**
 * Strips 5% FTA pass-through VAT from a VAT-inclusive gross amount.
 */
export function stripVatFromGrossAed(
  grossInclVatAed: number,
  vatRate: number = UAE_STANDARD_VAT_RATE,
): { readonly netExclVatAed: number; readonly vatAmountAed: number } {
  const grossFils = toFils(grossInclVatAed);
  if (grossFils <= 0) {
    return { netExclVatAed: 0, vatAmountAed: 0 };
  }
  const netFils = Math.round(grossFils / (1 + vatRate));
  const vatFils = grossFils - netFils;
  return {
    netExclVatAed: fromFils(netFils),
    vatAmountAed: fromFils(vatFils),
  };
}

/**
 * UAE Corporate Tax: 0% up to AED 375,000, 9% above AED 375,000.
 */
export function calculateUaeCorporateTax(annualizedTaxableProfitAed: number): number {
  const profitFils = toFils(annualizedTaxableProfitAed);
  const thresholdFils = toFils(UAE_CORPORATE_TAX_THRESHOLD_AED);
  if (profitFils <= thresholdFils) {
    return 0;
  }
  const taxableExcessFils = profitFils - thresholdFils;
  const taxFils = Math.round(taxableExcessFils * UAE_CORPORATE_TAX_RATE);
  return fromFils(taxFils);
}

/**
 * Evaluates EBITDA margin against Floor 10 & Floor 12 governance thresholds:
 * - HEALTHY: >= 30%
 * - WARNING: 15% - 29.99%
 * - CRITICAL: < 15%
 */
export function evaluateEbitdaGovernanceGuardrail(marginPct: number): {
  readonly status: EbitdaHealthStatus;
  readonly alerts: readonly EbitdaGovernanceAlert[];
} {
  if (marginPct >= EBITDA_HEALTH_THRESHOLDS.HEALTHY_MIN_PCT) {
    return { status: 'HEALTHY', alerts: [] };
  }

  if (marginPct >= EBITDA_HEALTH_THRESHOLDS.WARNING_MIN_PCT) {
    return {
      status: 'WARNING',
      alerts: [
        {
          floor: 'FLOOR_10_FINANCE_TAX',
          severity: 'WARNING',
          code: 'EBITDA_MARGIN_WARNING',
          message: `EBITDA margin (${marginPct.toFixed(2)}%) is below the 30% healthy threshold.`,
        },
      ],
    };
  }

  return {
    status: 'CRITICAL',
    alerts: [
      {
        floor: 'FLOOR_10_FINANCE_TAX',
        severity: 'CRITICAL',
        code: 'EBITDA_MARGIN_CRITICAL',
        message: `EBITDA margin (${marginPct.toFixed(2)}%) breached the 15% critical Floor 10 guardrail.`,
      },
      {
        floor: 'FLOOR_12_EXECUTIVE_GOVERNANCE',
        severity: 'CRITICAL',
        code: 'EBITDA_MARGIN_CRITICAL',
        message: `Executive escalation: EBITDA margin (${marginPct.toFixed(2)}%) requires Floor 12 review.`,
      },
    ],
  };
}

/**
 * Computes Top-Down EBITDA and verifies Bottom-Up reconciliation:
 * Top-Down: EBITDA = GrossCommissionExclVAT - DirectAgentSplits - OperatingExpenses
 * Bottom-Up: NetIncome + Interest + Taxes + Depreciation + Amortization
 */
export function calculateEbitda(input: EbitdaInputPeriod): EbitdaReport {
  const grossFils = toFils(input.grossCommissionExclVat);
  const splitsFils = toFils(input.directAgentSplits);
  const opexFils = toFils(input.operatingExpenses);
  const depFils = toFils(input.depreciation);
  const amortFils = toFils(input.amortization);
  const interestFils = toFils(input.interestExpense);

  const ebitdaFils = grossFils - splitsFils - opexFils;
  const ebitFils = ebitdaFils - depFils - amortFils;
  const ebtFils = ebitFils - interestFils;

  const taxProvisionAed =
    input.uaeCorporateTaxProvision !== undefined
      ? fromFils(toFils(input.uaeCorporateTaxProvision))
      : calculateUaeCorporateTax(fromFils(ebtFils));
  const taxFils = toFils(taxProvisionAed);

  const netIncomeFils = ebtFils - taxFils;
  const bottomUpFils = netIncomeFils + interestFils + taxFils + depFils + amortFils;

  const ebitda = fromFils(ebitdaFils);
  const ebitdaMarginPct =
    grossFils > 0 ? Math.round((ebitdaFils / grossFils) * 10_000) / 100 : 0;

  const guardrail = evaluateEbitdaGovernanceGuardrail(ebitdaMarginPct);
  const alerts: EbitdaGovernanceAlert[] = [...guardrail.alerts];

  const unclearedPdcFils = toFils(input.unclearedPdcAmountAed ?? 0);
  if (unclearedPdcFils > 0) {
    alerts.push({
      floor: 'FLOOR_10_FINANCE_TAX',
      severity: 'WARNING',
      code: 'CASHFLOW_PDC_DIVERGENCE',
      message: `EBITDA diverges from realized cash flow by AED ${fromFils(unclearedPdcFils).toLocaleString()} in uncleared PDCs.`,
    });
  }

  return {
    periodStartIso: input.periodStartIso,
    periodEndIso: input.periodEndIso,
    division: input.division,
    grossCommissionExclVat: fromFils(grossFils),
    directAgentSplits: fromFils(splitsFils),
    operatingExpenses: fromFils(opexFils),
    depreciation: fromFils(depFils),
    amortization: fromFils(amortFils),
    interestExpense: fromFils(interestFils),
    uaeCorporateTaxProvision: fromFils(taxFils),
    ebitda,
    ebitdaMarginPct,
    netIncome: fromFils(netIncomeFils),
    bottomUpEbitdaCheck: fromFils(bottomUpFils),
    reconciled: ebitdaFils === bottomUpFils,
    status: guardrail.status,
    alerts,
  };
}

export function calculateDepartmentalBreakdown(
  division: EbitdaDivision,
  grossCommissionExclVat: number,
  directAgentSplits: number,
  operatingExpenses: number,
): DepartmentalEbitdaBreakdown {
  const grossFils = toFils(grossCommissionExclVat);
  const splitsFils = toFils(directAgentSplits);
  const opexFils = toFils(operatingExpenses);
  const ebitdaFils = grossFils - splitsFils - opexFils;
  const ebitdaMarginPct =
    grossFils > 0 ? Math.round((ebitdaFils / grossFils) * 10_000) / 100 : 0;
  const { status } = evaluateEbitdaGovernanceGuardrail(ebitdaMarginPct);

  return {
    division,
    grossCommissionExclVat: fromFils(grossFils),
    directAgentSplits: fromFils(splitsFils),
    operatingExpenses: fromFils(opexFils),
    ebitda: fromFils(ebitdaFils),
    ebitdaMarginPct,
    status,
  };
}
