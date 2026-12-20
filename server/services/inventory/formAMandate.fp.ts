/**
 * Pure FP Landlord Exclusive Mandate (Form A) Tracker (Point 30).
 * Tracks Form A signing status, expiry countdown, and commission tier.
 */

export type MandateDealType = 'SALE' | 'LEASE';

export interface FormAMandateInput {
  dealType: MandateDealType;
  priceOrAnnualRentAed: number;
  signedAtIso: string | null;
  expiresAtIso: string | null;
  now?: Date;
}

export interface FormAMandateStatus {
  isActive: boolean;
  daysRemaining: number;
  commissionAed: number;
}

export function evaluateFormAMandate(input: FormAMandateInput): FormAMandateStatus {
  const nowMs = (input.now ?? new Date(0)).getTime();
  const expiresMs = input.expiresAtIso ? new Date(input.expiresAtIso).getTime() : NaN;
  const daysRemaining = Number.isFinite(expiresMs)
    ? Math.max(0, Math.ceil((expiresMs - nowMs) / 86_400_000))
    : 0;

  const isActive = Boolean(input.signedAtIso) && daysRemaining > 0;
  const rawCommission =
    input.dealType === 'SALE'
      ? Math.round(input.priceOrAnnualRentAed * 0.02)
      : Math.max(5_000, Math.round(input.priceOrAnnualRentAed * 0.05));

  return {
    isActive,
    daysRemaining,
    commissionAed: rawCommission,
  };
}
