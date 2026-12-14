// server/domains/deal/deal.repo.oop.ts (< 350 lines | AEG-042 & AEG-046)
import { DealStateMachine, type DealStateSnapshot } from './deal.state.oop';

export interface VersionedDealRecord extends DealStateSnapshot {
  readonly version: number;
}

export interface IDealPersistencePort {
  findById(dealId: string): Promise<VersionedDealRecord | null>;
  compareAndSwap(record: VersionedDealRecord, expectedVersion: number): Promise<boolean>;
}

export class DealRepository {
  constructor(private readonly store: IDealPersistencePort) {}

  public async load(dealId: string): Promise<{ aggregate: DealStateMachine; version: number }> {
    const row = await this.store.findById(dealId);
    if (!row) throw new Error(`DEAL_REPO_ERR:NOT_FOUND:${dealId}`);
    const { version, ...snapshot } = row;
    return { aggregate: new DealStateMachine(snapshot), version };
  }

  public async save(aggregate: DealStateMachine, expectedVersion: number): Promise<number> {
    const nextVersion = expectedVersion + 1;
    const committed = await this.store.compareAndSwap(
      { ...aggregate.snapshot, version: nextVersion },
      expectedVersion
    );
    if (!committed) {
      throw new Error(`DEAL_REPO_ERR:OPTIMISTIC_LOCK_CONFLICT:${aggregate.snapshot.dealId}`);
    }
    return nextVersion;
  }
}
