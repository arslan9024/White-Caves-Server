// server/domains/deal/deal.events.oop.ts (< 350 lines | AEG-042 & AEG-046)
import type { DealAction, DealStateSnapshot } from './deal.state.oop';

export interface DealDomainEvent {
  readonly eventId: string;
  readonly dealId: string;
  readonly actionType: DealAction['type'];
  readonly snapshot: Readonly<DealStateSnapshot>;
  readonly occurredAtIso: string;
}

export type DealEventSubscriber = (event: DealDomainEvent) => Promise<void>;

export class DealOutboxBus {
  private readonly outbox: DealDomainEvent[] = [];
  private readonly subscribers = new Map<DealAction['type'] | '*', Set<DealEventSubscriber>>();

  public on(topic: DealAction['type'] | '*', handler: DealEventSubscriber): () => void {
    const bucket = this.subscribers.get(topic) ?? new Set<DealEventSubscriber>();
    bucket.add(handler);
    this.subscribers.set(topic, bucket);
    return () => bucket.delete(handler);
  }

  public enqueue(action: DealAction, snapshot: Readonly<DealStateSnapshot>): DealDomainEvent {
    const evt: DealDomainEvent = Object.freeze({
      eventId: `EVT-${snapshot.dealId}-${Date.now()}`,
      dealId: snapshot.dealId,
      actionType: action.type,
      snapshot,
      occurredAtIso: new Date().toISOString(),
    });
    this.outbox.push(evt);
    return evt;
  }

  public async flush(): Promise<number> {
    const batch = this.outbox.splice(0, this.outbox.length);
    for (const evt of batch) {
      const specific = this.subscribers.get(evt.actionType) ?? [];
      const wildcard = this.subscribers.get('*') ?? [];
      await Promise.all([...specific, ...wildcard].map((fn) => fn(evt)));
    }
    return batch.length;
  }
}
