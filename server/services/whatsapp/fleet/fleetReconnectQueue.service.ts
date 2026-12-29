/**
 * fleetReconnectQueue.service.ts — Sequential `reconnectAll` orchestrator.
 * Recovers disconnected SIMs sequentially with 4–8s jitter, skipping `UNDER_REVIEW`,
 * and broadcasts live `whatsapp:fleet:update` events on each transition.
 * AEG-042 (<350 lines) | AEG-046 (OOP service)
 */

export type ReconnectSimStatus =
  | 'READY'
  | 'SYNCING'
  | 'NEEDS_PAIRING'
  | 'UNDER_REVIEW'
  | 'RECOVERING'
  | 'DISCONNECTED';

export interface ReconnectQueueItem {
  phoneDigits: string;
  status: ReconnectSimStatus;
}

export interface ReconnectQueueDeps {
  getFleetSims: () => Promise<ReconnectQueueItem[]>;
  recoverSim: (phoneDigits: string) => Promise<ReconnectSimStatus>;
  emitFleetUpdate: (payload: { phoneDigits: string; status: ReconnectSimStatus }) => void;
  jitterRangeMs?: [number, number];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class FleetReconnectQueueService {
  private isRunning = false;

  constructor(private readonly deps: ReconnectQueueDeps) {}

  get running(): boolean {
    return this.isRunning;
  }

  async reconnectAllDisconnected(): Promise<{ processed: string[]; skipped: string[] }> {
    if (this.isRunning) {
      return { processed: [], skipped: [] };
    }
    this.isRunning = true;
    const processed: string[] = [];
    const skipped: string[] = [];

    try {
      const sims = await this.deps.getFleetSims();
      const [minMs, maxMs] = this.deps.jitterRangeMs ?? [4000, 8000];

      for (const sim of sims) {
        if (sim.status === 'UNDER_REVIEW' || sim.status !== 'DISCONNECTED') {
          skipped.push(sim.phoneDigits);
          continue;
        }

        this.deps.emitFleetUpdate({ phoneDigits: sim.phoneDigits, status: 'RECOVERING' });
        const finalStatus = await this.deps.recoverSim(sim.phoneDigits);
        this.deps.emitFleetUpdate({ phoneDigits: sim.phoneDigits, status: finalStatus });
        processed.push(sim.phoneDigits);

        const delayMs = minMs + Math.floor(Math.random() * Math.max(1, maxMs - minMs));
        await sleep(delayMs);
      }

      return { processed, skipped };
    } finally {
      this.isRunning = false;
    }
  }
}
