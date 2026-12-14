// server/domains/finance/finance.events.oop.ts (< 350 lines | AEG-042, AEG-043-P, AEG-046)
import type { DealDomainEvent } from '../deal/deal.events.oop';
import { VatInvoiceAggregate } from './finance.oop';

export interface ZohoInvoicePayload {
  readonly externalReferenceId: string;
  readonly dealId: string;
  readonly netCommissionAed: string;
  readonly vat5PercentAed: string;
  readonly grossTotalAed: string;
  readonly taxTreatment: 'UAE_STANDARD_5_PCT';
}

export interface IZohoBooksPort {
  createDraftOrPaidInvoice(payload: ZohoInvoicePayload): Promise<{ readonly zohoInvoiceId: string }>;
}

function filsToAedString(fils: bigint): string {
  const whole = fils / 100n;
  const remainder = (fils % 100n).toString().padStart(2, '0');
  return `${whole}.${remainder}`;
}

export class FinanceZohoSyncHandler {
  private readonly syncedDealIds = new Set<string>();

  constructor(private readonly zohoPort: IZohoBooksPort) {}

  public async onDealClosed(
    event: DealDomainEvent,
    invoice: VatInvoiceAggregate
  ): Promise<string | null> {
    if (event.actionType !== 'COMPLETE_TRANSFER') return null;
    if (this.syncedDealIds.has(event.dealId)) return null;

    const snap = invoice.snapshot;
    if (!snap.paymentCleared) {
      throw new Error(`ZOHO_SYNC_BLOCKED:UNPAID_INVOICE_${snap.invoiceId}`);
    }

    const payload: ZohoInvoicePayload = Object.freeze({
      externalReferenceId: snap.invoiceId,
      dealId: event.dealId,
      netCommissionAed: filsToAedString(snap.netFeeFils),
      vat5PercentAed: filsToAedString(snap.vat5PercentFils),
      grossTotalAed: filsToAedString(snap.grossTotalFils),
      taxTreatment: 'UAE_STANDARD_5_PCT',
    });

    const { zohoInvoiceId } = await this.zohoPort.createDraftOrPaidInvoice(payload);
    this.syncedDealIds.add(event.dealId);
    return zohoInvoiceId;
  }
}
