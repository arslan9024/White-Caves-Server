/**
 * portalFeedValidator.fp.ts — Pure FP (AEG-046)
 * Trakheesi & Form-A Watchdog for `/api/feeds/portals.xml` and Morning Briefing.
 * - Excludes listings missing valid RERA Trakheesi permits.
 * - Flags Trakheesi permits and Form A agreements expiring within 14 days.
 * Zero I/O imports.
 */

export const EXPIRY_WARNING_DAYS = 14;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface PortalListingCandidate {
  readonly id: string;
  readonly title?: string | null;
  readonly trakheesiPermitNo?: string | null;
  readonly trakheesiExpiryDate?: Date | string | null;
  readonly formAExpiryDate?: Date | string | null;
}

export interface PortalFeedValidationResult<T extends PortalListingCandidate> {
  readonly validListings: T[];
  readonly excludedIds: string[];
  readonly expiringWithin14Days: Array<{
    readonly id: string;
    readonly title: string;
    readonly type: 'TRAKHEESI' | 'FORM_A';
    readonly daysRemaining: number;
  }>;
}

function toTimestamp(value: Date | string | null | undefined): number | null {
  if (!value) return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Returns true if the listing has a non-empty Trakheesi permit number and
 * an expiry date strictly in the future relative to `now`.
 */
export function hasValidTrakheesiPermit(
  listing: PortalListingCandidate,
  now: Date = new Date(0)
): boolean {
  const permit = String(listing.trakheesiPermitNo || '').trim();
  if (!permit) return false;
  const expiryMs = toTimestamp(listing.trakheesiExpiryDate);
  if (expiryMs === null) return false;
  return expiryMs > now.getTime();
}

/**
 * Filters listings for `/api/feeds/portals.xml` and collects 14-day expiry alerts
 * for both RERA Trakheesi permits and Form A agreements.
 */
export function validatePortalFeedListings<T extends PortalListingCandidate>(
  listings: readonly T[],
  now: Date = new Date(0)
): PortalFeedValidationResult<T> {
  const nowMs = now.getTime();
  const warningCutoffMs = nowMs + EXPIRY_WARNING_DAYS * MS_PER_DAY;

  const validListings: T[] = [];
  const excludedIds: string[] = [];
  const expiringWithin14Days: PortalFeedValidationResult<T>['expiringWithin14Days'] = [];

  for (const listing of listings) {
    if (hasValidTrakheesiPermit(listing, now)) {
      validListings.push(listing);
    } else {
      excludedIds.push(listing.id);
    }

    const title = String(listing.title || listing.id);
    const trakheesiMs = toTimestamp(listing.trakheesiExpiryDate);
    if (trakheesiMs !== null && trakheesiMs > nowMs && trakheesiMs <= warningCutoffMs) {
      expiringWithin14Days.push({
        id: listing.id,
        title,
        type: 'TRAKHEESI',
        daysRemaining: Math.ceil((trakheesiMs - nowMs) / MS_PER_DAY),
      });
    }

    const formAMs = toTimestamp(listing.formAExpiryDate);
    if (formAMs !== null && formAMs > nowMs && formAMs <= warningCutoffMs) {
      expiringWithin14Days.push({
        id: listing.id,
        title,
        type: 'FORM_A',
        daysRemaining: Math.ceil((formAMs - nowMs) / MS_PER_DAY),
      });
    }
  }

  return { validListings, excludedIds, expiringWithin14Days };
}
