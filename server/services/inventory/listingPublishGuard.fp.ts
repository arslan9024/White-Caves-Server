/**
 * RERA Trakheesi Permit & Form A Publish Guard (AEG-046)
 * Blocks any unit from publishing on White-Caves-Web or portals.xml unless:
 * - status === 'AVAILABLE'
 * - trakheesiPermitNo is non-empty
 * - trakheesiExpiryDate is valid and unexpired
 * - formAStatus === 'SIGNED'
 */

export interface PublishGuardInput {
  readonly status: string;
  readonly trakheesiPermitNo?: string | null;
  readonly trakheesiExpiryDate?: Date | string | null;
  readonly formAStatus?: string | null;
}

export interface PublishGuardResult {
  readonly canPublish: boolean;
  readonly reasons: string[];
}

export function evaluateListingPublishGuard(
  unit: PublishGuardInput,
  now: Date = new Date(0),
): PublishGuardResult {
  const reasons: string[] = [];

  if (unit.status !== 'AVAILABLE') {
    reasons.push(`STATUS_NOT_AVAILABLE:${unit.status}`);
  }
  if (!unit.trakheesiPermitNo || unit.trakheesiPermitNo.trim().length < 4) {
    reasons.push('MISSING_TRAKHEESI_PERMIT');
  }
  if (!unit.trakheesiExpiryDate) {
    reasons.push('MISSING_TRAKHEESI_EXPIRY');
  } else {
    const expiry = unit.trakheesiExpiryDate instanceof Date
      ? unit.trakheesiExpiryDate
      : new Date(unit.trakheesiExpiryDate);
    if (Number.isNaN(expiry.getTime()) || expiry.getTime() <= now.getTime()) {
      reasons.push('TRAKHEESI_PERMIT_EXPIRED');
    }
  }
  if (unit.formAStatus !== 'SIGNED') {
    reasons.push(`FORM_A_NOT_SIGNED:${unit.formAStatus ?? 'MISSING'}`);
  }

  return { canPublish: reasons.length === 0, reasons };
}
