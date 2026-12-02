export function verifyBackupMetadata(
  sizeBytes: number,
  modifiedAtMs: number,
  maxAgeHours = 26,
  nowMs: number = Date.now(),
): { ok: boolean; reason?: string } {
  if (sizeBytes <= 0) return { ok: false, reason: 'BACKUP_EMPTY' };
  const ageHours = (nowMs - modifiedAtMs) / 3_600_000;
  if (ageHours > maxAgeHours) return { ok: false, reason: `BACKUP_STALE_${Math.round(ageHours)}H` };
  return { ok: true };
}
