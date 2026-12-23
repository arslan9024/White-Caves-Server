/**
 * ebitda.types.ts — Immutable EBITDA Contracts & Constants (EBITDA-01)
 *
 * Strict types and readonly constants only — zero runtime logic.
 * Aligned with AEG-042 (<350 lines), AEG-046 (Hybrid OOP/FP), and UAE Corporate Tax.
 */

export type EbitdaDivision = 'LEASING' | 'SECONDARY_SALES' | 'PROPERTY_MANAGEMENT';

export type EbitdaDivisionFilter = 'ALL' | EbitdaDivision;

export type EbitdaHealthStatus = 'HEALTHY' | 'WARNING' | 'CRITICAL';

export const EBITDA_HEALTH_THRESHOLDS = {
  HEALTHY_MIN_PCT: 30,
  WARNING_MIN_PCT: 15,
} as const;

export const UAE_CORPORATE_TAX_THRESHOLD_AED = 375_000;
export const UAE_CORPORATE_TAX_RATE = 0.09;
export const UAE_STANDARD_VAT_RATE = 0.05;

export interface EbitdaInputPeriod {
  readonly periodStartIso: string;
  readonly periodEndIso: string;
  readonly division: EbitdaDivisionFilter;
  readonly grossCommissionExclVat: number;
  readonly directAgentSplits: number;
  readonly operatingExpenses: number;
  readonly depreciation: number;
  readonly amortization: number;
  readonly interestExpense: number;
  readonly uaeCorporateTaxProvision?: number;
  readonly unclearedPdcAmountAed?: number;
}

export interface DepartmentalEbitdaBreakdown {
  readonly division: EbitdaDivision;
  readonly grossCommissionExclVat: number;
  readonly directAgentSplits: number;
  readonly operatingExpenses: number;
  readonly ebitda: number;
  readonly ebitdaMarginPct: number;
  readonly status: EbitdaHealthStatus;
}

export interface EbitdaGovernanceAlert {
  readonly floor: 'FLOOR_10_FINANCE_TAX' | 'FLOOR_12_EXECUTIVE_GOVERNANCE';
  readonly severity: 'WARNING' | 'CRITICAL';
  readonly code: 'EBITDA_MARGIN_WARNING' | 'EBITDA_MARGIN_CRITICAL' | 'CASHFLOW_PDC_DIVERGENCE';
  readonly message: string;
}

export interface EbitdaReport {
  readonly periodStartIso: string;
  readonly periodEndIso: string;
  readonly division: EbitdaDivisionFilter;
  readonly grossCommissionExclVat: number;
  readonly directAgentSplits: number;
  readonly operatingExpenses: number;
  readonly depreciation: number;
  readonly amortization: number;
  readonly interestExpense: number;
  readonly uaeCorporateTaxProvision: number;
  readonly ebitda: number;
  readonly ebitdaMarginPct: number;
  readonly netIncome: number;
  readonly bottomUpEbitdaCheck: number;
  readonly reconciled: boolean;
  readonly status: EbitdaHealthStatus;
  readonly alerts: readonly EbitdaGovernanceAlert[];
}

export interface EbitdaQueryResponse {
  readonly ok: boolean;
  readonly report: EbitdaReport;
  readonly divisions: readonly DepartmentalEbitdaBreakdown[];
  readonly cashFlowDivergenceAed: number;
  readonly generatedAtIso: string;
}
