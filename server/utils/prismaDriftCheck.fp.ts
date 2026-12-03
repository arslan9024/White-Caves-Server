/**
 * Pure functional parser for `prisma migrate status` CLI output.
 * Detects schema drift, pending migrations, and failed migrations.
 */

export interface PrismaDriftReport {
  readonly inSync: boolean;
  readonly hasDrift: boolean;
  readonly hasFailedMigrations: boolean;
  readonly pendingMigrations: readonly string[];
  readonly failedMigrations: readonly string[];
  readonly summary: string;
}

const PENDING_HEADER_RE = /following migration(?:\(s\)|s)? have not yet been applied:/i;
const FAILED_HEADER_RE = /following migration(?:\(s\)|s)? failed:/i;
const DRIFT_RE = /drift detected|not in sync with your migration history/i;
const UP_TO_DATE_RE = /database schema is up to date/i;
const MIGRATION_LINE_RE = /^\s*(\d{14}_[a-zA-Z0-9_-]+)\s*$/;

/**
 * Extracts migration folder names following a section header until a blank line or non-migration line.
 */
const extractMigrationSection = (
  lines: readonly string[],
  headerPattern: RegExp
): readonly string[] => {
  const headerIdx = lines.findIndex((line: any) => headerPattern.test(line));
  if (headerIdx === -1) return [];

  const collected: string[] = [];
  for (let i = headerIdx + 1; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      if (collected.length > 0) break;
      continue;
    }
    const match = MIGRATION_LINE_RE.exec(trimmed);
    if (match) {
      collected.push(match[1]);
    } else if (collected.length > 0) {
      break;
    }
  }
  return collected;
};

/**
 * Parses raw stdout/stderr from `npx prisma migrate status` into a structured drift report.
 */
export const parsePrismaMigrateStatus = (output: string): PrismaDriftReport => {
  const normalized = output.trim();
  if (!normalized) {
    return {
      inSync: false,
      hasDrift: false,
      hasFailedMigrations: false,
      pendingMigrations: [],
      failedMigrations: [],
      summary: 'Empty prisma migrate status output',
    };
  }

  const lines = normalized.split(/\r?\n/);
  const pendingMigrations = extractMigrationSection(lines, PENDING_HEADER_RE);
  const failedMigrations = extractMigrationSection(lines, FAILED_HEADER_RE);
  const hasDrift = DRIFT_RE.test(normalized);
  const hasFailedMigrations = failedMigrations.length > 0 || /migration.*failed/i.test(normalized);
  const isUpToDate =
    UP_TO_DATE_RE.test(normalized) &&
    !hasDrift &&
    pendingMigrations.length === 0 &&
    !hasFailedMigrations;

  const summary = isUpToDate
    ? 'Database schema is up to date'
    : [
        hasDrift ? 'Schema drift detected' : null,
        pendingMigrations.length > 0
          ? `${pendingMigrations.length} pending migration(s)`
          : null,
        hasFailedMigrations ? `${failedMigrations.length || 1} failed migration(s)` : null,
      ]
        .filter((part: any): part is string => part !== null)
        .join('; ') || 'Schema status requires attention';

  return {
    inSync: isUpToDate,
    hasDrift,
    hasFailedMigrations,
    pendingMigrations,
    failedMigrations,
    summary,
  };
};
