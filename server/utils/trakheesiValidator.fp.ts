export function validateTrakheesiPermit(
  permitNumber: string | null | undefined,
  expiryDate: Date | string | null | undefined,
  now: Date = new Date(),
): { valid: boolean; reason?: string } {
  const clean = String(permitNumber || '').trim();
  if (!/^\d{8,14}$/.test(clean)) {
    return { valid: false, reason: 'INVALID_TRAKHEESI_FORMAT: Must be 8-14 digits' };
  }
  if (!expiryDate) return { valid: false, reason: 'MISSING_TRAKHEESI_EXPIRY' };
  const expMs = new Date(expiryDate).getTime();
  if (Number.isNaN(expMs) || expMs <= now.getTime()) {
    return { valid: false, reason: 'EXPIRED_TRAKHEESI_PERMIT' };
  }
  return { valid: true };
}
