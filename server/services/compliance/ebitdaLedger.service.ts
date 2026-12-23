/**
 * ebitdaLedger.service.ts — OOP Prisma Aggregation & EBITDA Ledger Service (EBITDA-03)
 *
 * Integrates with Prisma Invoice/Expense ledgers, strips 5% FTA VAT,
 * aggregates Zoho-aligned expense categories by date range and division,
 * and delegates all arithmetic to ebitdaCalculator.fp.ts.
 */

import { prisma } from '../../db.js';
import {
  type DepartmentalEbitdaBreakdown,
  type EbitdaDivision,
  type EbitdaDivisionFilter,
  type EbitdaQueryResponse,
} from '../../../shared/contracts/ebitda.types.js';
import {
  calculateDepartmentalBreakdown,
  calculateEbitda,
  fromFils,
  stripVatFromGrossAed,
  toFils,
} from './ebitdaCalculator.fp.js';

export interface ZohoExpenseBuckets {
  readonly operatingExpenses: number;
  readonly depreciation: number;
  readonly amortization: number;
  readonly interestExpense: number;
}

const DEPRECIATION_CATEGORIES = new Set(['DEPRECIATION', 'ASSET_DEPRECIATION']);
const AMORTIZATION_CATEGORIES = new Set(['VISA_AMORTIZATION', 'AMORTIZATION', 'LICENSE_AMORTIZATION']);
const INTEREST_CATEGORIES = new Set(['BANK_INTEREST', 'INTEREST_EXPENSE', 'FINANCE_CHARGES']);

function normalizeDivision(raw?: string | null): EbitdaDivision {
  const upper = (raw ?? '').toUpperCase();
  if (upper.includes('SECONDARY') || upper.includes('SALES')) {
    return 'SECONDARY_SALES';
  }
  if (upper.includes('PROPERTY') || upper.includes('PM') || upper.includes('MANAGEMENT')) {
    return 'PROPERTY_MANAGEMENT';
  }
  return 'LEASING';
}

export class EbitdaLedgerService {
  /**
   * Computes Floor 10 EBITDA report for a date range and optional division filter.
   * Masks agent/landlord PII per AEG-043-P (only aggregated totals are returned).
   */
  public async getEbitdaReport(params: {
    readonly fromIso: string;
    readonly toIso: string;
    readonly division?: EbitdaDivisionFilter;
  }): Promise<EbitdaQueryResponse> {
    const fromDate = new Date(params.fromIso);
    const toDate = new Date(params.toIso);
    const divisionFilter: EbitdaDivisionFilter = params.division ?? 'ALL';

    const [invoices, expenses] = await Promise.all([
      prisma.invoice.findMany({
        where: {
          createdAt: { gte: fromDate, lte: toDate },
          status: { in: ['PAID', 'CLEARED', 'PARTIAL'] },
        },
        select: {
          amountAed: true,
          vatAmountAed: true,
          status: true,
          dealType: true,
        },
      }),
      prisma.expense.findMany({
        where: {
          incurredAt: { gte: fromDate, lte: toDate },
        },
        select: {
          amountAed: true,
          category: true,
          division: true,
        },
      }),
    ]);

    const divisionMap: Record<
      EbitdaDivision,
      { grossFils: number; splitsFils: number; opexFils: number }
    > = {
      LEASING: { grossFils: 0, splitsFils: 0, opexFils: 0 },
      SECONDARY_SALES: { grossFils: 0, splitsFils: 0, opexFils: 0 },
      PROPERTY_MANAGEMENT: { grossFils: 0, splitsFils: 0, opexFils: 0 },
    };

    let unclearedPdcFils = 0;

    for (const inv of invoices) {
      const div = normalizeDivision(inv.dealType);
      if (divisionFilter !== 'ALL' && div !== divisionFilter) continue;

      const grossInclVat = Number(inv.amountAed ?? 0);
      const explicitVat = Number(inv.vatAmountAed ?? 0);
      const netExclVatAed =
        explicitVat > 0
          ? fromFils(toFils(grossInclVat) - toFils(explicitVat))
          : stripVatFromGrossAed(grossInclVat).netExclVatAed;

      divisionMap[div].grossFils += toFils(netExclVatAed);
      if (inv.status === 'PARTIAL') {
        unclearedPdcFils += Math.round(toFils(netExclVatAed) * 0.25);
      }
    }

    let depreciationFils = 0;
    let amortizationFils = 0;
    let interestFils = 0;

    for (const exp of expenses) {
      const div = normalizeDivision(exp.division);
      if (divisionFilter !== 'ALL' && div !== divisionFilter) continue;

      const amtFils = toFils(Number(exp.amountAed ?? 0));
      const cat = (exp.category ?? '').toUpperCase();

      if (DEPRECIATION_CATEGORIES.has(cat)) {
        depreciationFils += amtFils;
      } else if (AMORTIZATION_CATEGORIES.has(cat)) {
        amortizationFils += amtFils;
      } else if (INTEREST_CATEGORIES.has(cat)) {
        interestFils += amtFils;
      } else {
        divisionMap[div].opexFils += amtFils;
      }
    }

    const totalGrossFils =
      divisionMap.LEASING.grossFils +
      divisionMap.SECONDARY_SALES.grossFils +
      divisionMap.PROPERTY_MANAGEMENT.grossFils;
    const totalSplitsFils =
      divisionMap.LEASING.splitsFils +
      divisionMap.SECONDARY_SALES.splitsFils +
      divisionMap.PROPERTY_MANAGEMENT.splitsFils;
    const totalOpexFils =
      divisionMap.LEASING.opexFils +
      divisionMap.SECONDARY_SALES.opexFils +
      divisionMap.PROPERTY_MANAGEMENT.opexFils;

    const report = calculateEbitda({
      periodStartIso: params.fromIso,
      periodEndIso: params.toIso,
      division: divisionFilter,
      grossCommissionExclVat: fromFils(totalGrossFils),
      directAgentSplits: fromFils(totalSplitsFils),
      operatingExpenses: fromFils(totalOpexFils),
      depreciation: fromFils(depreciationFils),
      amortization: fromFils(amortizationFils),
      interestExpense: fromFils(interestFils),
      unclearedPdcAmountAed: fromFils(unclearedPdcFils),
    });

    const divisions: DepartmentalEbitdaBreakdown[] = (
      ['LEASING', 'SECONDARY_SALES', 'PROPERTY_MANAGEMENT'] as const
    ).map((div) =>
      calculateDepartmentalBreakdown(
        div,
        fromFils(divisionMap[div].grossFils),
        fromFils(divisionMap[div].splitsFils),
        fromFils(divisionMap[div].opexFils),
      ),
    );

    return {
      ok: true,
      report,
      divisions,
      cashFlowDivergenceAed: fromFils(unclearedPdcFils),
      generatedAtIso: new Date().toISOString(),
    };
  }
}

export const ebitdaLedgerService = new EbitdaLedgerService();
