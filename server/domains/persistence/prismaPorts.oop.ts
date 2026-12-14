// server/domains/persistence/prismaPorts.oop.ts (< 350 lines | GAP-06)
export interface OptimisticRecord {
  readonly id: string;
  readonly version: number;
}

export class OptimisticLockRepository<T extends OptimisticRecord> {
  private readonly store = new Map<string, T>();

  public save(record: T): T {
    const existing = this.store.get(record.id);
    if (existing && existing.version !== record.version) {
      throw new Error(
        `PRISMA_OPT_LOCK_ERR:VERSION_MISMATCH_${record.id}_EXPECTED_${existing.version}_GOT_${record.version}`
      );
    }
    const next = Object.freeze({ ...record, version: record.version + 1 }) as T;
    this.store.set(record.id, next);
    return next;
  }

  public findById(id: string): T | null {
    return this.store.get(id) ?? null;
  }
}
