/**
 * listingPublishGuard.fp.ts — Pure FP module (AEG-046 & AEG-043-P)
 *
 * Canonical statutory publishability gate for White-Caves-Web public endpoints
 * and the portal XML feed endpoint (Property Finder, Bayut, Dubizzle).
 *
 * A unit may publish ONLY when ALL three conditions hold:
 *   1. `status` resolves to `'AVAILABLE'` (not RESERVED, LEASED, RENTED, SOLD, OFF_MARKET)
 *   2. `trakheesiPermitNo` (or `reraPermitNumber`) is present, formatted validly, and strictly unexpired (`> now`)
 *   3. `formAStatus === 'SIGNED'` (and if `formAExpiryDate` is provided, strictly unexpired)
 *
 * Zero I/O, zero side effects.
 */

export type PublishBlockReason =
  | 'STATUS_NOT_AVAILABLE'
  | 'MISSING_TRAKHEESI_PERMIT'
  | 'INVALID_TRAKHEESI_PERMIT'
  | 'MISSING_TRAKHEESI_EXPIRY'
  | 'TRAKHEESI_PERMIT_EXPIRED'
  | 'FORM_A_NOT_SIGNED'
  | 'FORM_A_EXPIRED';

export interface ListingPublishCandidate {
  readonly id?: string;
  readonly status?: string | null;
  readonly statusCode?: number | null;
  readonly trakheesiPermitNo?: string | null;
  readonly reraPermitNumber?: string | null;
  readonly trakheesiPermit?: string | null;
  readonly trakheesiExpiryDate?: Date | string | null;
  readonly reraPermitExpiryDate?: Date | string | null;
  readonly trakheesiExpiresAt?: Date | string | null;
  readonly formAStatus?: string | null;
  readonly formAExpiryDate?: Date | string | null;
}

export interface ListingPublishDecision {
  readonly allowed: boolean;
  readonly reason: PublishBlockReason | null;
  readonly normalizedStatus: 'AVAILABLE' | 'RESERVED' | 'LEASED' | 'OFF_MARKET';
  readonly permitNo: string | null;
  readonly permitExpiresAtIso: string | null;
  readonly formAStatus: 'SIGNED' | 'PENDING' | 'EXPIRED' | 'MISSING';
}

const PERMIT_PATTERN = /^[A-Z0-9][A-Z0-9\-/]{4,31}$/i;
const AVAILABLE_STATUS_CODES = new Set([1, 2, 6]); // 1=Available for Rent, 2=Looks Vacant, 6=Vacant
const LEASED_STATUS_CODES = new Set([3, 4]); // 3=Occupied by owner, 4=Rented

function parseTimestamp(raw: Date | string | null | undefined): number | null {
  if (!raw) return null;
  const ms = raw instanceof Date ? raw.getTime() : Date.parse(String(raw));
  return Number.isFinite(ms) ? ms : null;
}

export function normalizeListingStatus(
  status?: string | null,
  statusCode?: number | null
): 'AVAILABLE' | 'RESERVED' | 'LEASED' | 'OFF_MARKET' {
  if (typeof status === 'string' && status.trim().length > 0) {
    const upper = status.trim().toUpperCase();
    if (upper === 'AVAILABLE' || upper === 'VACANT' || upper === 'AVAILABLE_FOR_RENT') {
      if (typeof statusCode === 'number' && LEASED_STATUS_CODES.has(statusCode)) {
        return 'LEASED';
      }
      return 'AVAILABLE';
    }
    if (upper === 'RESERVED' || upper === 'UNDER_OFFER' || upper === 'BOOKED') {
      return 'RESERVED';
    }
    if (upper === 'LEASED' || upper === 'RENTED' || upper === 'SOLD' || upper === 'LEASED_SOLD') {
      return 'LEASED';
    }
    return 'OFF_MARKET';
  }

  if (typeof statusCode === 'number') {
    if (AVAILABLE_STATUS_CODES.has(statusCode)) return 'AVAILABLE';
    if (LEASED_STATUS_CODES.has(statusCode)) return 'LEASED';
  }

  return 'OFF_MARKET';
}

export function resolveTrakheesiPermitNo(candidate: ListingPublishCandidate): string | null {
  const raw =
    candidate.trakheesiPermitNo ??
    candidate.trakheesiPermit ??
    candidate.reraPermitNumber ??
    null;
  if (!raw) return null;
  const trimmed = String(raw).trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function isValidTrakheesiPermitFormat(permitNo: string | null | undefined): boolean {
  if (!permitNo) return false;
  return PERMIT_PATTERN.test(permitNo.trim());
}

/**
 * Pure deterministic publish guard for White-Caves-Web and portals.xml.
 */
export function evaluateListingPublishGuard(
  candidate: ListingPublishCandidate,
  now: Date = new Date(0)
): ListingPublishDecision {
  const normalizedStatus = normalizeListingStatus(candidate.status, candidate.statusCode);
  const permitNo = resolveTrakheesiPermitNo(candidate);
  const rawFormA = String(candidate.formAStatus ?? '').trim().toUpperCase();
  const normalizedFormA: ListingPublishDecision['formAStatus'] =
    rawFormA === 'SIGNED'
      ? 'SIGNED'
      : rawFormA === 'EXPIRED'
        ? 'EXPIRED'
        : rawFormA === 'PENDING'
          ? 'PENDING'
          : 'MISSING';

  if (normalizedStatus !== 'AVAILABLE') {
    return {
      allowed: false,
      reason: 'STATUS_NOT_AVAILABLE',
      normalizedStatus,
      permitNo,
      permitExpiresAtIso: null,
      formAStatus: normalizedFormA,
    };
  }

  if (!permitNo) {
    return {
      allowed: false,
      reason: 'MISSING_TRAKHEESI_PERMIT',
      normalizedStatus,
      permitNo: null,
      permitExpiresAtIso: null,
      formAStatus: normalizedFormA,
    };
  }

  if (!isValidTrakheesiPermitFormat(permitNo)) {
    return {
      allowed: false,
      reason: 'INVALID_TRAKHEESI_PERMIT',
      normalizedStatus,
      permitNo,
      permitExpiresAtIso: null,
      formAStatus: normalizedFormA,
    };
  }

  const rawExpiry =
    candidate.trakheesiExpiryDate ??
    candidate.trakheesiExpiresAt ??
    candidate.reraPermitExpiryDate ??
    null;

  const expiryMs = parseTimestamp(rawExpiry);
  if (expiryMs === null) {
    return {
      allowed: false,
      reason: 'MISSING_TRAKHEESI_EXPIRY',
      normalizedStatus,
      permitNo,
      permitExpiresAtIso: null,
      formAStatus: normalizedFormA,
    };
  }

  const permitExpiresAtIso = new Date(expiryMs).toISOString();
  if (expiryMs <= now.getTime()) {
    return {
      allowed: false,
      reason: 'TRAKHEESI_PERMIT_EXPIRED',
      normalizedStatus,
      permitNo,
      permitExpiresAtIso,
      formAStatus: normalizedFormA,
    };
  }

  if (normalizedFormA !== 'SIGNED') {
    return {
      allowed: false,
      reason: normalizedFormA === 'EXPIRED' ? 'FORM_A_EXPIRED' : 'FORM_A_NOT_SIGNED',
      normalizedStatus,
      permitNo,
      permitExpiresAtIso,
      formAStatus: normalizedFormA,
    };
  }

  if (candidate.formAExpiryDate) {
    const formAExpiryMs = parseTimestamp(candidate.formAExpiryDate);
    if (formAExpiryMs !== null && formAExpiryMs <= now.getTime()) {
      return {
        allowed: false,
        reason: 'FORM_A_EXPIRED',
        normalizedStatus,
        permitNo,
        permitExpiresAtIso,
        formAStatus: 'EXPIRED',
      };
    }
  }

  return {
    allowed: true,
    reason: null,
    normalizedStatus: 'AVAILABLE',
    permitNo,
    permitExpiresAtIso,
    formAStatus: 'SIGNED',
  };
}

export function canPublishListing(
  candidate: ListingPublishCandidate,
  now: Date = new Date(0)
): boolean {
  return evaluateListingPublishGuard(candidate, now).allowed;
}

export function filterPublishableListings<T extends ListingPublishCandidate>(
  listings: readonly T[],
  now: Date = new Date(0)
): T[] {
  return listings.filter((item) => evaluateListingPublishGuard(item, now).allowed);
}
