// server/services/finance/dealCashPayroll.fp.ts (< 350 lines | AEG-042, AEG-043-P & AEG-046)

export const UAE_VAT_BPS = 500; // 5.00%

export interface CommissionVatBreakdownFils {
  readonly grossCommissionFils: number;
  readonly vatFils: number;
  readonly totalInvoiceFils: number;
  readonly agentPayoutFils: number;
  readonly companyRetainedFils: number;
}

export interface DealFinancialSnapshot {
  readonly dealId: string;
  readonly dealType: 'LEASE' | 'SALE';
  readonly signedForms: readonly string[];
  readonly pdcOrEscrowVerified: boolean;
  readonly zohoInvoiceIssued: boolean;
  readonly zohoReceiptCleared: boolean;
}

export interface AgentPayrollInput {
  readonly laborCardId: string;
  readonly routingCode: string;
  readonly iban: string;
  readonly payStartDateIso: string;
  readonly payEndDateIso: string;
  readonly fixedSalaryFils: number;
  readonly clearedCommissionFils: number;
}

export interface ZohoInvoiceRecord {
  readonly invoiceId: string;
  readonly subtotalFils: number;
  readonly vatFils: number;
  readonly issuedAtIso: string;
}

export interface ZohoBillRecord {
  readonly billId: string;
  readonly subtotalFils: number;
  readonly vatFils: number;
  readonly issuedAtIso: string;
}

export interface FtaVat201Summary {
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly box1bStandardRatedSuppliesFils: number;
  readonly box1bOutputVatFils: number;
  readonly box9StandardRatedExpensesFils: number;
  readonly box9InputVatFils: number;
  readonly netVatPayableFils: number;
}

/**
 * Compute 5% UAE VAT and agent/company commission split in integer fils (1 AED = 100 fils).
 */
export function computeCommissionAndVatFils(
  grossCommissionFils: number,
  agentSplitBps: number,
): CommissionVatBreakdownFils {
  const safeGross = Math.max(0, Math.round(grossCommissionFils));
  const clampedBps = Math.max(0, Math.min(10000, Math.round(agentSplitBps)));
  const vatFils = Math.round((safeGross * UAE_VAT_BPS) / 10000);
  const totalInvoiceFils = safeGross + vatFils;
  const agentPayoutFils = Math.round((safeGross * clampedBps) / 10000);
  const companyRetainedFils = safeGross - agentPayoutFils;

  return {
    grossCommissionFils: safeGross,
    vatFils,
    totalInvoiceFils,
    agentPayoutFils,
    companyRetainedFils,
  };
}

/**
 * Gate final deal closure (LEASED / SOLD) on RERA/DLD forms, PDC/escrow, Zoho Invoice, and cleared Zoho Receipt.
 */
export function evaluateFullDealClosingGate(
  deal: DealFinancialSnapshot,
): { readonly readyToClose: boolean; readonly blockers: readonly string[] } {
  const blockers: string[] = [];
  const requiredForms =
    deal.dealType === 'LEASE'
      ? ['FORM_A', 'FORM_B', 'TENANCY', 'EJARI']
      : ['FORM_A', 'FORM_B', 'FORM_F', 'TITLE_DEED'];

  for (const form of requiredForms) {
    if (!deal.signedForms.includes(form)) {
      blockers.push(`MISSING_${form}`);
    }
  }
  if (!deal.pdcOrEscrowVerified) {
    blockers.push('PDC_OR_ESCROW_UNVERIFIED');
  }
  if (!deal.zohoInvoiceIssued) {
    blockers.push('ZOHO_INVOICE_NOT_ISSUED');
  }
  if (!deal.zohoReceiptCleared) {
    blockers.push('ZOHO_CLIENT_RECEIPT_NOT_CLEARED');
  }

  return { readyToClose: blockers.length === 0, blockers };
}

/**
 * Format UAE MOHRE WPS .SIF rows (EDR + SCR) for Al Ansari Exchange export.
 */
export function buildWpsSifRecords(
  monthIso: string,
  records: readonly AgentPayrollInput[],
): { readonly lines: readonly string[]; readonly totalPayrollFils: number } {
  let totalPayrollFils = 0;
  const edrLines = records.map(rec => {
    const fixedAed = (rec.fixedSalaryFils / 100).toFixed(2);
    const variableAed = (rec.clearedCommissionFils / 100).toFixed(2);
    totalPayrollFils += rec.fixedSalaryFils + rec.clearedCommissionFils;
    return [
      'EDR',
      rec.laborCardId,
      rec.routingCode,
      rec.iban,
      rec.payStartDateIso,
      rec.payEndDateIso,
      fixedAed,
      variableAed,
      '0',
    ].join(',');
  });

  const totalAed = (totalPayrollFils / 100).toFixed(2);
  const scrLine = ['SCR', monthIso, String(records.length), totalAed, 'AED'].join(',');

  return {
    lines: [...edrLines, scrLine],
    totalPayrollFils,
  };
}

/**
 * Aggregate 5% Output VAT (Box 1b) and Input VAT (Box 9) into an FTA VAT-201 summary in fils.
 */
export function aggregateFtaVat201Summary(
  periodStart: string,
  periodEnd: string,
  invoices: readonly ZohoInvoiceRecord[],
  bills: readonly ZohoBillRecord[],
): FtaVat201Summary {
  const box1bStandardRatedSuppliesFils = invoices.reduce((sum, i) => sum + i.subtotalFils, 0);
  const box1bOutputVatFils = invoices.reduce((sum, i) => sum + i.vatFils, 0);
  const box9StandardRatedExpensesFils = bills.reduce((sum, b) => sum + b.subtotalFils, 0);
  const box9InputVatFils = bills.reduce((sum, b) => sum + b.vatFils, 0);

  return {
    periodStart,
    periodEnd,
    box1bStandardRatedSuppliesFils,
    box1bOutputVatFils,
    box9StandardRatedExpensesFils,
    box9InputVatFils,
    netVatPayableFils: box1bOutputVatFils - box9InputVatFils,
  };
}
