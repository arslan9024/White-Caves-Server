// server/services/deals/maryInventoryApproval.service.ts (< 350 lines | AEG-042 & AEG-046)
import {
  buildInternalInventoryDraft,
  canApproveListingForPortal,
  sanitizeListingForPublicFeed,
  type HotLeadSummary,
  type InternalPropertyRecord,
  type PublicMaskedListing,
} from './maryInventoryApproval.fp';
import {
  evaluateFullDealClosingGate,
  type DealFinancialSnapshot,
} from '../finance/dealCashPayroll.fp';
import { zohoFinanceSyncService } from '../finance/zohoFinanceSync.service';

export class MaryInventoryApprovalService {
  private readonly inventoryById = new Map<string, InternalPropertyRecord>();

  public sendHotLeadToMaryQueue(intake: HotLeadSummary): InternalPropertyRecord {
    const propertyId = `DH2-${intake.clusterName.toUpperCase().replace(/\s+/g, '-')}-${intake.threadId}`;
    const existing = this.inventoryById.get(propertyId);
    if (existing) {
      return existing;
    }
    const draft = buildInternalInventoryDraft(intake, propertyId);
    this.inventoryById.set(propertyId, draft);
    return draft;
  }

  public getPendingMaryQueue(): InternalPropertyRecord[] {
    return Array.from(this.inventoryById.values()).filter(
      item => item.reviewStatus === 'PENDING_MARY_REVIEW',
    );
  }

  public approvePropertyForPortal(
    propertyId: string,
    approvedBy: string,
    approveForPortal: boolean,
  ): { readonly record: InternalPropertyRecord; readonly gate: { readonly allowed: boolean; readonly missing: readonly string[] } } {
    const existing = this.inventoryById.get(propertyId);
    if (!existing) {
      throw new Error(`Property ${propertyId} not found in Mary's Floor 7 queue`);
    }

    const updated: InternalPropertyRecord = {
      ...existing,
      reviewStatus: approveForPortal ? 'PORTAL_APPROVED' : 'INTERNAL_ONLY',
      approvedBy,
      approvedAtIso: new Date().toISOString(),
    };
    const gate = canApproveListingForPortal(updated);
    const finalized: InternalPropertyRecord = {
      ...updated,
      portalPublished: approveForPortal && gate.allowed,
    };
    this.inventoryById.set(propertyId, finalized);

    return { record: finalized, gate };
  }

  public listPublicMaskedListings(): PublicMaskedListing[] {
    return Array.from(this.inventoryById.values())
      .filter(item => canApproveListingForPortal(item).allowed)
      .map(sanitizeListingForPublicFeed);
  }

  public atomicCloseDeal(snapshot: DealFinancialSnapshot): {
    readonly closed: boolean;
    readonly status: 'LEASED' | 'SOLD' | 'BLOCKED';
    readonly blockers: readonly string[];
  } {
    const enriched: DealFinancialSnapshot = {
      ...snapshot,
      zohoInvoiceIssued:
        snapshot.zohoInvoiceIssued || zohoFinanceSyncService.hasIssuedInvoice(snapshot.dealId),
      zohoReceiptCleared:
        snapshot.zohoReceiptCleared || zohoFinanceSyncService.hasClearedReceipt(snapshot.dealId),
    };
    const gate = evaluateFullDealClosingGate(enriched);
    if (!gate.readyToClose) {
      return { closed: false, status: 'BLOCKED', blockers: gate.blockers };
    }
    return {
      closed: true,
      status: snapshot.dealType === 'LEASE' ? 'LEASED' : 'SOLD',
      blockers: [],
    };
  }
}

export const maryInventoryApprovalService = new MaryInventoryApprovalService();

