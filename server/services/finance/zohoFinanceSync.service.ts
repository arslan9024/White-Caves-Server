// server/services/finance/zohoFinanceSync.service.ts (< 350 lines | AEG-042 & AEG-046)
import {
  aggregateFtaVat201Summary,
  buildWpsSifRecords,
  computeCommissionAndVatFils,
  type AgentPayrollInput,
  type CommissionVatBreakdownFils,
  type FtaVat201Summary,
  type ZohoBillRecord,
  type ZohoInvoiceRecord,
} from './dealCashPayroll.fp';

export interface ZohoSyncInvoiceResult {
  readonly dealId: string;
  readonly invoiceId: string;
  readonly idempotencyKey: string;
  readonly breakdown: CommissionVatBreakdownFils;
}

export interface ZohoClientReceiptResult {
  readonly dealId: string;
  readonly receiptId: string;
  readonly clearedAtIso: string;
  readonly commissionReleased: boolean;
}

export class ZohoFinanceSyncService {
  private readonly invoicesByDeal = new Map<string, ZohoSyncInvoiceResult>();
  private readonly receiptsByDeal = new Map<string, ZohoClientReceiptResult>();
  private readonly invoiceLedger: ZohoInvoiceRecord[] = [];
  private readonly billLedger: ZohoBillRecord[] = [];
  private readonly pendingPayrollQueue: AgentPayrollInput[] = [];

  public syncDealInvoiceToZoho(
    dealId: string,
    grossCommissionFils: number,
    agentSplitBps: number,
  ): ZohoSyncInvoiceResult {
    const existing = this.invoicesByDeal.get(dealId);
    if (existing) {
      return existing;
    }

    const breakdown = computeCommissionAndVatFils(grossCommissionFils, agentSplitBps);
    const invoiceId = `ZINV-${dealId}`;
    const result: ZohoSyncInvoiceResult = {
      dealId,
      invoiceId,
      idempotencyKey: `zoho-inv-${dealId}`,
      breakdown,
    };

    this.invoicesByDeal.set(dealId, result);
    this.invoiceLedger.push({
      invoiceId,
      subtotalFils: breakdown.grossCommissionFils,
      vatFils: breakdown.vatFils,
      issuedAtIso: new Date().toISOString(),
    });
    return result;
  }

  public recordClientReceiptInZoho(
    dealId: string,
    agentPayrollMeta?: Omit<AgentPayrollInput, 'clearedCommissionFils'>,
  ): ZohoClientReceiptResult {
    const existing = this.receiptsByDeal.get(dealId);
    if (existing) {
      return existing;
    }

    const invoice = this.invoicesByDeal.get(dealId);
    if (!invoice) {
      throw new Error(`Cannot record Zoho receipt before invoice is issued for deal ${dealId}`);
    }

    const clearedAtIso = new Date().toISOString();
    const receipt: ZohoClientReceiptResult = {
      dealId,
      receiptId: `ZRCP-${dealId}`,
      clearedAtIso,
      commissionReleased: true,
    };
    this.receiptsByDeal.set(dealId, receipt);

    this.billLedger.push({
      billId: `ZBILL-${dealId}`,
      subtotalFils: invoice.breakdown.agentPayoutFils,
      vatFils: 0,
      issuedAtIso: clearedAtIso,
    });

    if (agentPayrollMeta) {
      this.pendingPayrollQueue.push({
        ...agentPayrollMeta,
        clearedCommissionFils: invoice.breakdown.agentPayoutFils,
      });
    }

    return receipt;
  }

  public hasClearedReceipt(dealId: string): boolean {
    return this.receiptsByDeal.has(dealId);
  }

  public hasIssuedInvoice(dealId: string): boolean {
    return this.invoicesByDeal.has(dealId);
  }

  public generateWpsSifBatch(monthIso: string): {
    readonly monthIso: string;
    readonly sifContent: string;
    readonly totalPayrollFils: number;
  } {
    const { lines, totalPayrollFils } = buildWpsSifRecords(monthIso, this.pendingPayrollQueue);
    return {
      monthIso,
      sifContent: lines.join('\n'),
      totalPayrollFils,
    };
  }

  public exportFtaVat201Report(startIso: string, endIso: string): FtaVat201Summary {
    return aggregateFtaVat201Summary(startIso, endIso, this.invoiceLedger, this.billLedger);
  }
}

export const zohoFinanceSyncService = new ZohoFinanceSyncService();
