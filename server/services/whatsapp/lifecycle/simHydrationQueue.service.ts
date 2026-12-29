import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';
import { isSovereignMasterPhone } from '../sessionIdCodec.fp.js';
// ============================================================================
// FILE: server/services/whatsapp/lifecycle/simHydrationQueue.service.ts
// AEGIS V6.0 | Master-First Concurrency-1 SIM Hydration Queue (OOP, AEG-042)
// ============================================================================

export const MAX_CONCURRENT_BROWSER_BOOTS = 1;
export const INTER_SIM_STAGGER_MS = 4_000;
export const MASTER_SESSION_KEY = FLEET_MASTER_PHONE_DIGITS;

export type SimQueueStage = 'QUEUED_BEHIND_MASTER' | 'LAUNCHING' | 'COMPLETED';

export interface SimQueueTelemetryEvent {
  readonly phoneDigits: string;
  readonly position: number;
  readonly totalQueued: number;
  readonly status: SimQueueStage;
}

export interface QueuedSimTask {
  readonly phoneDigits: string;
  readonly priority: 0 | 1;
  readonly run: () => Promise<void>;
  readonly resolve: () => void;
  readonly reject: (err: unknown) => void;
  cancelled: boolean;
}

export type QueueEmitter = (event: SimQueueTelemetryEvent) => void;

export class SimHydrationQueueService {
  private readonly queue: QueuedSimTask[] = [];
  private activeTask: QueuedSimTask | null = null;
  private masterHydrated = false;
  private shuttingDown = false;
  private readonly staggerMs: number;
  private emitter: QueueEmitter | null = null;

  constructor(staggerMs = INTER_SIM_STAGGER_MS) {
    this.staggerMs = staggerMs;
  }

  public setEmitter(emitter: QueueEmitter): void {
    this.emitter = emitter;
  }

  public markMasterReady(): void {
    this.masterHydrated = true;
    void this.drain();
  }

  public resetMasterReady(): void {
    this.masterHydrated = false;
  }

  public getQueueSnapshot(): readonly SimQueueTelemetryEvent[] {
    return this.queue.map((task, idx) => ({
      phoneDigits: task.phoneDigits,
      position: idx + 1,
      totalQueued: this.queue.length,
      status: 'QUEUED_BEHIND_MASTER',
    }));
  }

  public enqueue(
    phoneDigits: string,
    priority: 0 | 1,
    run: () => Promise<void>,
  ): Promise<void> {
    if (this.shuttingDown) {
      return Promise.reject(new Error(`Queue shutting down; rejected ${phoneDigits}`));
    }

    const existing = this.queue.find((t) => t.phoneDigits === phoneDigits && !t.cancelled);
    if (existing) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve, reject) => {
      const task: QueuedSimTask = {
        phoneDigits,
        priority,
        run,
        resolve,
        reject,
        cancelled: false,
      };

      if (priority === 0 || isSovereignMasterPhone(phoneDigits)) {
        this.queue.unshift(task);
      } else {
        this.queue.push(task);
      }

      this.emitPositions();
      void this.drain();
    });
  }

  public cancelQueuedSim(phoneDigits: string): boolean {
    const idx = this.queue.findIndex((t) => t.phoneDigits === phoneDigits);
    if (idx === -1) return false;
    const [removed] = this.queue.splice(idx, 1);
    if (removed) {
      removed.cancelled = true;
      removed.resolve();
    }
    this.emitPositions();
    return true;
  }

  public flushQueueOnShutdown(): void {
    this.shuttingDown = true;
    while (this.queue.length > 0) {
      const task = this.queue.shift();
      if (task) {
        task.cancelled = true;
        task.resolve();
      }
    }
  }

  private emitPositions(): void {
    if (!this.emitter) return;
    const total = this.queue.length;
    this.queue.forEach((task, idx) => {
      this.emitter?.({
        phoneDigits: task.phoneDigits,
        position: idx + 1,
        totalQueued: total,
        status: 'QUEUED_BEHIND_MASTER',
      });
    });
  }

  private async drain(): Promise<void> {
    if (this.activeTask || this.shuttingDown || this.queue.length === 0) {
      return;
    }

    const next = this.queue[0];
    if (!next) return;

    // Priority 1 secondary SIMs must wait until Master has hydrated
    if (next.priority === 1 && !this.masterHydrated) {
      this.emitPositions();
      return;
    }

    this.queue.shift();
    this.activeTask = next;
    this.emitter?.({
      phoneDigits: next.phoneDigits,
      position: 0,
      totalQueued: this.queue.length,
      status: 'LAUNCHING',
    });

    try {
      await next.run();
      if (next.priority === 0 || isSovereignMasterPhone(next.phoneDigits)) {
        this.masterHydrated = true;
      }
      this.emitter?.({
        phoneDigits: next.phoneDigits,
        position: 0,
        totalQueued: this.queue.length,
        status: 'COMPLETED',
      });
      next.resolve();
    } catch (err) {
      if (next.priority === 0 || isSovereignMasterPhone(next.phoneDigits)) {
        this.masterHydrated = true;
      }
      next.reject(err);
    } finally {
      this.activeTask = null;
      if (!this.shuttingDown && this.queue.length > 0) {
        if (this.staggerMs > 0) {
          await new Promise((r) => setTimeout(r, this.staggerMs));
        }
        void this.drain();
      }
    }
  }
}

export const simHydrationQueueService = new SimHydrationQueueService();
