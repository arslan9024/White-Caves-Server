/**
 * ebitdaLedger.service.ts — OOP Prisma Aggregation & EBITDA Ledger Service (EBITDA-03)
 *
 * Integrates with Prisma Invoice/Expense ledgers, strips 5% FTA VAT,
 * aggregates Zoho-aligned expense categories by date range and division,
 * and delegates all arithmetic to ebitdaCalculator.fp.ts.
 */

import { db as prisma } from '../../db.js';
import { pdcLedgerService, type PdcLedgerService } from '../tenancy/pdcLedger.service.js';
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

export interface ZohoExpenseSyncRow {
  readonly accountName: string;
  readonly amount: number;
  readonly date: string;
  readonly division?: string;
  readonly referenceNumber?: string;
}

export type CanonicalZohoCategory =
  | 'PORTAL_CREDITS'
  | 'MARKETING'
  | 'SALARIES'
  | 'VISA_AMORTIZATION'
  | 'DEPRECIATION'
  | 'BANK_INTEREST'
  | 'OPERATING_EXPENSE';

const DEPRECIATION_CATEGORIES = new Set(['DEPRECIATION', 'ASSET_DEPRECIATION']);
const AMORTIZATION_CATEGORIES = new Set(['VISA_AMORTIZATION', 'AMORTIZATION', 'LICENSE_AMORTIZATION']);
const INTEREST_CATEGORIES = new Set(['BANK_INTEREST', 'INTEREST_EXPENSE', 'FINANCE_CHARGES']);

export function mapZohoExpenseCategory(rawCategory: string): CanonicalZohoCategory {
  const norm = rawCategory.trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (norm.includes('PORTAL') || norm.includes('BAYUT') || norm.includes('PROPERTY_FINDER') || norm.includes('DUBIZZLE')) {
    return 'PORTAL_CREDITS';
  }
  if (norm.includes('MARKETING') || norm.includes('ADVERTISING') || norm.includes('LEAD_GEN')) {
    return 'MARKETING';
  }
  if (norm.includes('VISA') && norm.includes('AMORT')) {
    return 'VISA_AMORTIZATION';
  }
  if (norm.includes('AMORTIZATION') || norm.includes('LICENSE_AMORTIZATION')) {
    return 'VISA_AMORTIZATION';
  }
  if (norm.includes('SALAR') || norm.includes('PAYROLL') || norm.includes('WPS')) {
    return 'SALARIES';
  }
  if (norm.includes('DEPRECIATION')) {
    return 'DEPRECIATION';
  }
  if (norm.includes('BANK_INTEREST') || norm.includes('INTEREST') || norm.includes('FINANCE_CHARGES')) {
    return 'BANK_INTEREST';
  }
  return 'OPERATING_EXPENSE';
}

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
  constructor(private readonly pdcLedger: PdcLedgerService = pdcLedgerService) {}

  /**
   * Parse Zoho Books CSV export text into structured expense rows.
   */
  public parseZohoExpenseCsv(csvText: string): ZohoExpenseSyncRow[] {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) return [];

    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    const idxAccount = headers.findIndex((h) => h.includes('account') || h.includes('category'));
    const idxAmount = headers.findIndex((h) => h.includes('amount') || h.includes('total'));
    const idxDate = headers.findIndex((h) => h.includes('date'));
    const idxDiv = headers.findIndex((h) => h.includes('division') || h.includes('department'));
    const idxRef = headers.findIndex((h) => h.includes('reference'));

    const rows: ZohoExpenseSyncRow[] = [];
    for (let i = 1; i < lines.length; i += 1) {
      const cols = lines[i].split(',').map((c) => c.trim());
      const amount = Number(idxAmount >= 0 ? cols[idxAmount] : 0);
      if (!Number.isFinite(amount) || amount <= 0) continue;
      rows.push({
        accountName: (idxAccount >= 0 ? cols[idxAccount] : '') || 'OPERATING_EXPENSE',
        amount,
        date: (idxDate >= 0 ? cols[idxDate] : '') || new Date().toISOString().slice(0, 10),
        division: idxDiv >= 0 ? cols[idxDiv] : undefined,
        referenceNumber: idxRef >= 0 ? cols[idxRef] : undefined,
      });
    }
    return rows;
  }

  /**
   * Sync Zoho Books CSV/API expense rows into Prisma Expense ledger
   * and return categorized EBITDA expense buckets.
   */
  public async syncZohoExpenses(rows: readonly ZohoExpenseSyncRow[]): Promise<{
    readonly ok: boolean;
    readonly syncedCount: number;
    readonly buckets: ZohoExpenseBuckets;
  }> {
    let opexFils = 0;
    let depFils = 0;
    let amortFils = 0;
    let intFils = 0;
    let syncedCount = 0;

    for (const row of rows) {
      const canonical = mapZohoExpenseCategory(row.accountName);
      const amtFils = toFils(row.amount);

      if (DEPRECIATION_CATEGORIES.has(canonical)) {
        depFils += amtFils;
      } else if (AMORTIZATION_CATEGORIES.has(canonical)) {
        amortFils += amtFils;
      } else if (INTEREST_CATEGORIES.has(canonical)) {
        intFils += amtFils;
      } else {
        opexFils += amtFils;
      }

      await prisma.expense.create({
        data: {
          amount: row.amount,
          category: canonical,
          date: new Date(row.date),
          description: row.referenceNumber ? `Zoho Sync: ${row.referenceNumber}` : `Zoho Sync: ${row.accountName}`,
        },
      });
      syncedCount += 1;
    }

    return {
      ok: true,
      syncedCount,
      buckets: {
        operatingExpenses: fromFils(opexFils),
        depreciation: fromFils(depFils),
        amortization: fromFils(amortFils),
        interestExpense: fromFils(intFils),
      },
    };
  }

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
          amount: true,
          vatAmount: true,
          status: true,
          type: true,
        },
      }),
      prisma.expense.findMany({
        where: {
          date: { gte: fromDate, lte: toDate },
        },
        select: {
          amount: true,
          category: true,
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
      const div = normalizeDivision(inv.type);
      if (divisionFilter !== 'ALL' && div !== divisionFilter) continue;

      const grossInclVat = Number(inv.amount ?? 0);
      const explicitVat = Number(inv.vatAmount ?? 0);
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
      const div = normalizeDivision(exp.category);
      if (divisionFilter !== 'ALL' && div !== divisionFilter) continue;

      const amtFils = toFils(Number(exp.amount ?? 0));
      const cat = mapZohoExpenseCategory(exp.category ?? '');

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

    // Reconcile uncleared PDC cheques from the PDC ledger against cashFlowDivergenceAed
    unclearedPdcFils += toFils(this.pdcLedger.getUnclearedChequesTotalAed());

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
