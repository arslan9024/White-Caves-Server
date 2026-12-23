/**
 * ebitdaLedger.test.ts — Zoho Expense Sync, Categorization & PDC Reconciliation Tests
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EbitdaLedgerService,
  mapZohoExpenseCategory,
} from '../services/compliance/ebitdaLedger.service.js';
import { db as prisma } from '../db.js';
import type { PdcLedgerService } from '../services/tenancy/pdcLedger.service.js';

vi.mock('../db.js', () => ({
  db: {
    expense: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
    invoice: {
      findMany: vi.fn(),
    },
  },
}));

describe('EbitdaLedgerService & Zoho Expense Categorization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('maps all Zoho Books expense categories to canonical EBITDA categories', () => {
    expect(mapZohoExpenseCategory('Portal Credits')).toBe('PORTAL_CREDITS');
    expect(mapZohoExpenseCategory('Bayut & Property Finder')).toBe('PORTAL_CREDITS');
    expect(mapZohoExpenseCategory('Dubizzle Listings')).toBe('PORTAL_CREDITS');
    expect(mapZohoExpenseCategory('Marketing & Lead Gen')).toBe('MARKETING');
    expect(mapZohoExpenseCategory('Visa Amortization')).toBe('VISA_AMORTIZATION');
    expect(mapZohoExpenseCategory('License Amortization')).toBe('VISA_AMORTIZATION');
    expect(mapZohoExpenseCategory('Salaries & WPS Payroll')).toBe('SALARIES');
    expect(mapZohoExpenseCategory('Asset Depreciation')).toBe('DEPRECIATION');
    expect(mapZohoExpenseCategory('Bank Interest')).toBe('BANK_INTEREST');
    expect(mapZohoExpenseCategory('Finance Charges')).toBe('BANK_INTEREST');
    expect(mapZohoExpenseCategory('Office Supplies')).toBe('OPERATING_EXPENSE');
  });

  it('parses Zoho Books CSV exports and skips invalid or zero-amount rows', () => {
    const mockPdc = { getUnclearedChequesTotalAed: vi.fn(() => 0) } as unknown as PdcLedgerService;
    const service = new EbitdaLedgerService(mockPdc);

    const csv = [
      'Account Name,Amount,Date,Division,Reference',
      'Portal Credits,12500,2026-12-01,Leasing,ZOH-001',
      'Salaries,45000,2026-12-05,Secondary Sales,ZOH-002',
      'Zero Row,0,2026-12-06,Leasing,ZOH-003',
      'Bank Interest,1500,2026-12-10,Property Management,ZOH-004',
    ].join('\n');

    const rows = service.parseZohoExpenseCsv(csv);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({
      accountName: 'Portal Credits',
      amount: 12500,
      date: '2026-12-01',
      division: 'Leasing',
      referenceNumber: 'ZOH-001',
    });
    expect(rows[2].accountName).toBe('Bank Interest');
  });

  it('syncs Zoho expense rows into Prisma and buckets OPEX, Depreciation, Amortization, and Interest', async () => {
    const mockPdc = { getUnclearedChequesTotalAed: vi.fn(() => 0) } as unknown as PdcLedgerService;
    const service = new EbitdaLedgerService(mockPdc);
    vi.mocked(prisma.expense.create).mockResolvedValue({} as never);

    const result = await service.syncZohoExpenses([
      { accountName: 'Portal Credits', amount: 10_000, date: '2026-12-01', referenceNumber: 'REF-1' },
      { accountName: 'Marketing', amount: 5_000, date: '2026-12-02' },
      { accountName: 'Salaries', amount: 25_000, date: '2026-12-03' },
      { accountName: 'Visa Amortization', amount: 3_000, date: '2026-12-04' },
      { accountName: 'Depreciation', amount: 4_000, date: '2026-12-05' },
      { accountName: 'Bank Interest', amount: 1_200, date: '2026-12-06' },
    ]);

    expect(result.ok).toBe(true);
    expect(result.syncedCount).toBe(6);
    expect(result.buckets).toEqual({
      operatingExpenses: 40_000,
      depreciation: 4_000,
      amortization: 3_000,
      interestExpense: 1_200,
    });
    expect(prisma.expense.create).toHaveBeenCalledTimes(6);
  });

  it('reconciles PDC cashFlowDivergenceAed from PARTIAL invoices and PdcLedgerService', async () => {
    const mockPdc = { getUnclearedChequesTotalAed: vi.fn(() => 15_000) } as unknown as PdcLedgerService;
    const service = new EbitdaLedgerService(mockPdc);

    vi.mocked(prisma.invoice.findMany).mockResolvedValue([
      { amount: 105_000, vatAmount: 5_000, status: 'PARTIAL', type: 'LEASING' },
    ] as never);
    vi.mocked(prisma.expense.findMany).mockResolvedValue([
      { amount: 20_000, category: 'Portal Credits' },
      { amount: 2_000, category: 'Bank Interest' },
    ] as never);

    const report = await service.getEbitdaReport({
      fromIso: '2026-12-01',
      toIso: '2026-12-31',
      division: 'ALL',
    });

    // Net commission = 100,000; 25% of PARTIAL = 25,000 + 15,000 from PdcLedgerService = 40,000
    expect(report.cashFlowDivergenceAed).toBe(40_000);
    expect(report.report.ebitda).toBe(80_000);
    expect(report.report.reconciled).toBe(true);
    expect(mockPdc.getUnclearedChequesTotalAed).toHaveBeenCalledTimes(1);
  });
});
