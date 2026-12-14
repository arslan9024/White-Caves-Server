// server/domains/deal/deal.controller.oop.ts (< 350 lines | AEG-042 & AEG-046)
import type { DealAction, DealStateSnapshot } from './deal.state.oop';
import { DealRepository } from './deal.repo.oop';
import { DealOutboxBus } from './deal.events.oop';

export class DealApplicationController {
  constructor(
    private readonly repo: DealRepository,
    private readonly bus: DealOutboxBus
  ) {}

  public async executeTransition(
    dealId: string,
    action: DealAction
  ): Promise<Readonly<DealStateSnapshot>> {
    const { aggregate, version } = await this.repo.load(dealId);
    const nextSnapshot = aggregate.dispatch(action);
    await this.repo.save(aggregate, version);
    this.bus.enqueue(action, nextSnapshot);
    await this.bus.flush();
    return nextSnapshot;
  }
}
