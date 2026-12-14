// server/domains/sync/sheetsSync.oop.ts (< 350 lines | GAP-03)
export interface SheetRowRecord {
  readonly externalRowId: string;
  readonly canonicalPhone: string;
  readonly fullName: string;
  readonly sourceSheet: string;
}

export class SheetsDeduplicatingSync {
  private readonly seenPhones = new Set<string>();

  public filterNewRows(rows: readonly SheetRowRecord[]): readonly SheetRowRecord[] {
    const unique: SheetRowRecord[] = [];
    for (const row of rows) {
      const normalized = row.canonicalPhone.replace(/\s+/g, '');
      if (!this.seenPhones.has(normalized)) {
        this.seenPhones.add(normalized);
        unique.push(Object.freeze({ ...row, canonicalPhone: normalized }));
      }
    }
    return Object.freeze(unique);
  }
}
