/**
 * trakheesiGate.fp.ts — Pure Trakheesi Permit & RERA 90-Day Renewal compliance gate.
 * Blocks expired permits from /api/feeds/portals.xml and queues renewal alerts for Morning Briefing.
 * AEG-042 (<350 lines) | AEG-046 (OOP/FP)
 */

export interface TrakheesiListingInput {
  id: string;
  title?: string | null;
  trakheesiPermitNo?: string | null;
  trakheesiExpiryDate?: Date | string | null;
  reraFormAExpiry?: Date | string | null;
}

export interface TrakheesiGateAlert {
  listingId: string;
  title: string;
  permitNo: string | null;
  reason: 'MISSING_PERMIT' | 'EXPIRED_PERMIT' | 'TRAKHEESI_14_DAY_EXPIRY_DUE' | 'RERA_90_DAY_RENEWAL_DUE';
  daysRemaining: number | null;
}

export interface TrakheesiGateResult<T extends TrakheesiListingInput> {
  eligible: T[];
  blocked: T[];
  morningBriefingAlerts: TrakheesiGateAlert[];
}

const MS_PER_DAY = 86_400_000;
const TRAKHEESI_WARNING_WINDOW_DAYS = 14;
const RERA_RENEWAL_WINDOW_DAYS = 90;

export function getDubaiDateKey(date: Date = new Date(Date.now())): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dubai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function maskListingId(id: string): string {
  const trimmed = id.trim();
  if (trimmed.length <= 4) return '****';
  return `***${trimmed.slice(-4)}`;
}

function toDateOrNull(value?: Date | string | null): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function evaluateTrakheesiPermit(
  listing: TrakheesiListingInput,
  now: Date = new Date(Date.now()),
): { allowed: boolean; alert: TrakheesiGateAlert | null } {
  const permitNo = listing.trakheesiPermitNo?.trim() || null;
  const title = listing.title?.trim() || listing.id;

  if (!permitNo) {
    return {
      allowed: false,
      alert: {
        listingId: listing.id,
        title,
        permitNo: null,
        reason: 'MISSING_PERMIT',
        daysRemaining: null,
      },
    };
  }

  const expiry = toDateOrNull(listing.trakheesiExpiryDate) ?? toDateOrNull(listing.reraFormAExpiry);
  if (!expiry) {
    return {
      allowed: false,
      alert: {
        listingId: listing.id,
        title,
        permitNo,
        reason: 'EXPIRED_PERMIT',
        daysRemaining: null,
      },
    };
  }

  const daysRemaining = Math.ceil((expiry.getTime() - now.getTime()) / MS_PER_DAY);
  if (daysRemaining <= 0) {
    return {
      allowed: false,
      alert: {
        listingId: listing.id,
        title,
        permitNo,
        reason: 'EXPIRED_PERMIT',
        daysRemaining,
      },
    };
  }

  if (daysRemaining <= TRAKHEESI_WARNING_WINDOW_DAYS) {
    return {
      allowed: true,
      alert: {
        listingId: listing.id,
        title,
        permitNo,
        reason: 'TRAKHEESI_14_DAY_EXPIRY_DUE',
        daysRemaining,
      },
    };
  }

  if (daysRemaining <= RERA_RENEWAL_WINDOW_DAYS) {
    return {
      allowed: true,
      alert: {
        listingId: listing.id,
        title,
        permitNo,
        reason: 'RERA_90_DAY_RENEWAL_DUE',
        daysRemaining,
      },
    };
  }

  return { allowed: true, alert: null };
}

export function applyTrakheesiGate<T extends TrakheesiListingInput>(
  listings: T[],
  now: Date = new Date(Date.now()),
): TrakheesiGateResult<T> {
  const eligible: T[] = [];
  const blocked: T[] = [];
  const morningBriefingAlerts: TrakheesiGateAlert[] = [];

  for (const listing of listings) {
    const res = evaluateTrakheesiPermit(listing, now);
    if (res.allowed) {
      eligible.push(listing);
    } else {
      blocked.push(listing);
    }
    if (res.alert) {
      morningBriefingAlerts.push(res.alert);
    }
  }

  return { eligible, blocked, morningBriefingAlerts };
}
