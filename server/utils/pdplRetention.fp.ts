export const DEFAULT_PDPL_RETENTION_DAYS = 365;

export function shouldSoftDeleteInactiveLead(
  lastActivityAt: Date | string,
  retentionDays: number = DEFAULT_PDPL_RETENTION_DAYS,
  now: Date = new Date(),
): boolean {
  const ageDays = (now.getTime() - new Date(lastActivityAt).getTime()) / 86_400_000;
  return ageDays > retentionDays;
}
