// server/services/deals/maryInventoryApproval.fp.ts (< 350 lines | AEG-042, AEG-043-P & AEG-046)

export type InventoryReviewStatus = 'PENDING_MARY_REVIEW' | 'PORTAL_APPROVED' | 'INTERNAL_ONLY';

export interface HotLeadSummary {
  readonly threadId: string;
  readonly clusterName: string;
  readonly bedrooms: number;
  readonly layoutType: string;
  readonly askingPriceAed: number;
  readonly listingType: 'RENT' | 'SALE';
  readonly landlordName: string;
  readonly landlordPhone: string;
  readonly verifiedDocs: readonly string[];
  readonly doorNumber?: string;
  readonly plotNumber?: string;
  readonly sdNumber?: string;
  readonly municipalityNo?: string;
  readonly dewaPremiseNo?: string;
  readonly trakheesiPermitNo?: string;
  readonly trakheesiExpiryIso?: string;
}

export interface InternalPropertyRecord extends HotLeadSummary {
  readonly propertyId: string;
  readonly reviewStatus: InventoryReviewStatus;
  readonly portalPublished: boolean;
  readonly assignedInventoryManager: 'Mary';
  readonly floor: 7;
  readonly approvedBy?: string;
  readonly approvedAtIso?: string;
}

export interface PublicMaskedListing {
  readonly propertyId: string;
  readonly community: 'DAMAC Hills 2';
  readonly clusterName: string;
  readonly bedrooms: number;
  readonly layoutType: string;
  readonly askingPriceAed: number;
  readonly listingType: 'RENT' | 'SALE';
  readonly trakheesiPermitNo: string;
}

/**
 * Route verified DAMAC Hills 2 landlord thread to Mary's Floor 7 review queue.
 * Never auto-publishes to public portals.
 */
export function buildInternalInventoryDraft(
  intake: HotLeadSummary,
  propertyId: string,
): InternalPropertyRecord {
  return {
    ...intake,
    propertyId,
    reviewStatus: 'PENDING_MARY_REVIEW',
    portalPublished: false,
    assignedInventoryManager: 'Mary',
    floor: 7,
  };
}

/**
 * Gate public portal syndication on Mary's explicit approval, KYC/DLD docs, and valid Trakheesi permit.
 */
export function canApproveListingForPortal(
  record: InternalPropertyRecord,
  nowMs: number = Date.now(),
): { readonly allowed: boolean; readonly missing: readonly string[] } {
  const missing: string[] = [];

  if (record.reviewStatus !== 'PORTAL_APPROVED') {
    missing.push('MARY_PORTAL_APPROVAL');
  }
  if (!record.verifiedDocs.includes('TITLE_DEED')) {
    missing.push('TITLE_DEED');
  }
  const hasIdentity =
    record.verifiedDocs.includes('EMIRATES_ID') || record.verifiedDocs.includes('PASSPORT');
  if (!hasIdentity) {
    missing.push('EMIRATES_ID_OR_PASSPORT');
  }
  if (!record.verifiedDocs.includes('DLD_FORM_A')) {
    missing.push('DLD_FORM_A');
  }
  if (!record.trakheesiPermitNo || record.trakheesiPermitNo.trim().length === 0) {
    missing.push('TRAKHEESI_PERMIT_NO');
  }
  if (!record.trakheesiExpiryIso) {
    missing.push('TRAKHEESI_EXPIRY');
  } else {
    const expiryMs = Date.parse(record.trakheesiExpiryIso);
    if (Number.isNaN(expiryMs) || expiryMs <= nowMs) {
      missing.push('TRAKHEESI_PERMIT_EXPIRED');
    }
  }

  return { allowed: missing.length === 0, missing };
}

/**
 * AEG-043-P: Strip all private unit/landlord identifiers for public pages and XML feeds.
 */
export function sanitizeListingForPublicFeed(property: InternalPropertyRecord): PublicMaskedListing {
  return {
    propertyId: property.propertyId,
    community: 'DAMAC Hills 2',
    clusterName: property.clusterName,
    bedrooms: property.bedrooms,
    layoutType: property.layoutType,
    askingPriceAed: property.askingPriceAed,
    listingType: property.listingType,
    trakheesiPermitNo: property.trakheesiPermitNo ?? '',
  };
}
