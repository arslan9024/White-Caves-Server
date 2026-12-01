/**
 * Pure FP Fuzzy Property Deduplicator for Google Sheets Sync (Fix 59)
 * Zero I/O imports (AEG-046).
 */

export interface SheetPropertyRow {
  externalId: string;
  community: string;
  cluster: string;
  unitCode?: string;
  bedrooms: number;
  annualRentAed: number;
}

export interface DeduplicationResult {
  unique: SheetPropertyRow[];
  duplicates: Array<{ kept: SheetPropertyRow; dropped: SheetPropertyRow; reason: string }>;
}

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function buildPropertyFingerprint(row: SheetPropertyRow): string {
  const comm = normalizeToken(row.community);
  const clus = normalizeToken(row.cluster);
  const unit = normalizeToken(row.unitCode ?? '');
  if (unit) {
    return `${comm}:${clus}:${unit}`;
  }
  const rentBucket = Math.round(row.annualRentAed / 5000) * 5000;
  return `${comm}:${clus}:br${row.bedrooms}:aed${rentBucket}`;
}

export function deduplicateProperties(rows: readonly SheetPropertyRow[]): DeduplicationResult {
  const seen = new Map<string, SheetPropertyRow>();
  const unique: SheetPropertyRow[] = [];
  const duplicates: DeduplicationResult['duplicates'] = [];

  for (const row of rows) {
    const fp = buildPropertyFingerprint(row);
    const existing = seen.get(fp);
    if (existing) {
      duplicates.push({
        kept: existing,
        dropped: row,
        reason: `Fuzzy fingerprint match (${fp})`,
      });
    } else {
      seen.set(fp, row);
      unique.push(row);
    }
  }
  return { unique, duplicates };
}
