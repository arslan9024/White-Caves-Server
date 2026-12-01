/**
 * Trakheesi Permit Guard (AEG-046 Pure FP)
 * Blocks publishing or syndicating any rental listing to White-Caves-Web or
 * /api/feeds/portals.xml unless trakheesiPermitNo is present and trakheesiExpiryDate
 * is strictly in the future. Auto-flags expired permits or leased units.
 */

export interface TrakheesiCheckInput {
  readonly trakheesiPermitNo?: string | null;
  readonly trakheesiExpiryDate?: Date | string | null;
  readonly status?: string | null;
  readonly statusCode?: number | null;
}

export interface TrakheesiCheckResult {
  readonly allowed: boolean;
  readonly reason: string | null;
  readonly permitNo: string | null;
  readonly expiresAtIso: string | null;
}

const LEASED_STATUSES = new Set(['leased', 'rented', 'sold', 'off_market']);
const LEASED_STATUS_CODES = new Set([3, 4]); // 3=Occupied by owner, 4=Rented

export function evaluateTrakheesiPublishability(
  input: TrakheesiCheckInput,
  now: Date = new Date()
): TrakheesiCheckResult {
  const permitNo = input.trakheesiPermitNo?.trim() || null;
  if (!permitNo) {
    return {
      allowed: false,
      reason: 'MISSING_TRAKHEESI_PERMIT',
      permitNo: null,
      expiresAtIso: null,
    };
  }

  if (input.status && LEASED_STATUSES.has(input.status.toLowerCase())) {
    return {
      allowed: false,
      reason: 'UNIT_ALREADY_LEASED_OR_OFF_MARKET',
      permitNo,
      expiresAtIso: null,
    };
  }

  if (typeof input.statusCode === 'number' && LEASED_STATUS_CODES.has(input.statusCode)) {
    return {
      allowed: false,
      reason: 'UNIT_STATUS_CODE_NOT_PUBLISHABLE',
      permitNo,
      expiresAtIso: null,
    };
  }

  if (!input.trakheesiExpiryDate) {
    return {
      allowed: false,
      reason: 'MISSING_TRAKHEESI_EXPIRY',
      permitNo,
      expiresAtIso: null,
    };
  }

  const expiry =
    input.trakheesiExpiryDate instanceof Date
      ? input.trakheesiExpiryDate
      : new Date(input.trakheesiExpiryDate);

  if (Number.isNaN(expiry.getTime()) || expiry.getTime() <= now.getTime()) {
    return {
      allowed: false,
      reason: 'TRAKHEESI_PERMIT_EXPIRED',
      permitNo,
      expiresAtIso: Number.isNaN(expiry.getTime()) ? null : expiry.toISOString(),
    };
  }

  return {
    allowed: true,
    reason: null,
    permitNo,
    expiresAtIso: expiry.toISOString(),
  };
}
