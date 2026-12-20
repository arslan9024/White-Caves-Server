/**
 * offHoursQueueDrain.service.ts — Single-flight, idempotent FIFO queue drain
 * worker for off-hours inbound WhatsApp messages when ACTIVE_WORK resumes.
 * AEG-042 (<350 lines) | AEG-046 (OOP service) | AEG-043-P (masked logs)
 */

import {
  canContinueDrain,
  computeDrainSpacingMs,
  DEFAULT_DRAIN_MAX_SPACING_MS,
  DEFAULT_DRAIN_MIN_SPACING_MS,
  maskDrainEventForLog,
} from './masterScheduleDrain.fp.js';
import {
  type MasterScheduleGuardService,
  type QueuedOffHoursInbound,
} from './masterScheduleGuard.service.js';

export interface OffHoursDrainTransport {
  isConnected: () => boolean;
  sendReply: (to: string, message: string) => Promise<void>;
  onQueueUpdated?: () => void;
  sleepFn?: (ms: number) => Promise<void>;
  randomFn?: () => number;
  minSpacingMs?: number;
  maxSpacingMs?: number;
}

export interface DrainRunResult {
  readonly drainedCount: number;
  readonly aborted: boolean;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export class OffHoursQueueDrainService {
  private isDraining = false;
  private monitorTimer: ReturnType<typeof setInterval> | null = null;
  private unsubscribeTransition: (() => void) | null = null;

  constructor(
    private readonly guard: MasterScheduleGuardService,
    private readonly transport: OffHoursDrainTransport,
  ) {}

  public get draining(): boolean {
    return this.isDraining;
  }

  public startMonitor(intervalMs = 30_000): void {
    if (!this.unsubscribeTransition) {
      this.unsubscribeTransition = this.guard.onTransitionToActiveWork(() => {
        void this.drainIfReady();
      });
    }

    if (!this.monitorTimer) {
      this.monitorTimer = setInterval(() => {
        this.guard.evaluate();
        void this.drainIfReady();
      }, intervalMs);
    }

    // Startup check: if already in ACTIVE_WORK with queued items, drain immediately
    const snap = this.guard.getScheduleStatusSnapshot();
    if (snap.isWorkAllowed && snap.queuedOffHoursInboundCount > 0) {
      void this.drainIfReady();
    }
  }

  public stopMonitor(): void {
    if (this.monitorTimer) {
      clearInterval(this.monitorTimer);
      this.monitorTimer = null;
    }
    if (this.unsubscribeTransition) {
      this.unsubscribeTransition();
      this.unsubscribeTransition = null;
    }
  }

  public async drainIfReady(): Promise<DrainRunResult> {
    if (this.isDraining) {
      return { drainedCount: 0, aborted: false };
    }

    const initialSnap = this.guard.getScheduleStatusSnapshot();
    if (!initialSnap.isWorkAllowed || initialSnap.queuedOffHoursInboundCount === 0) {
      return { drainedCount: 0, aborted: false };
    }

    this.isDraining = true;
    const sleep = this.transport.sleepFn ?? defaultSleep;
    const randomFn = this.transport.randomFn ?? Math.random;
    const minSpacing = this.transport.minSpacingMs ?? DEFAULT_DRAIN_MIN_SPACING_MS;
    const maxSpacing = this.transport.maxSpacingMs ?? DEFAULT_DRAIN_MAX_SPACING_MS;

    let drainedCount = 0;
    let aborted = false;

    try {
      if (initialSnap.warmUpRemainingMs > 0) {
        await sleep(initialSnap.warmUpRemainingMs);
      }

      for (let _iter = 0; _iter < 10_000; _iter++) {
        const snap = this.guard.getScheduleStatusSnapshot();
        if (snap.queuedOffHoursInboundCount === 0) {
          break;
        }
        if (!canContinueDrain(snap.isWorkAllowed, this.transport.isConnected())) {
          aborted = true;
          break;
        }

        const item: QueuedOffHoursInbound | undefined = this.guard.shiftOffHoursInboundQueue();
        if (!item) {
          break;
        }

        if (item.from && item.replyMessage) {
          try {
            await this.transport.sendReply(item.from, item.replyMessage);
            console.log(`${maskDrainEventForLog(item.maskedFrom, item.receivedAt)} status=SENT`);
          } catch (err) {
            this.guard.requeueOffHoursInboundFront(item);
            console.error(
              `${maskDrainEventForLog(item.maskedFrom, item.receivedAt)} status=FAILED_REQUEUED`,
              err instanceof Error ? err.message : String(err),
            );
            aborted = true;
            break;
          }
        } else {
          console.log(`${maskDrainEventForLog(item.maskedFrom, item.receivedAt)} status=DROPPED_NO_REPLY`);
        }

        drainedCount += 1;
        this.transport.onQueueUpdated?.();

        const remaining = this.guard.getScheduleStatusSnapshot().queuedOffHoursInboundCount;
        if (remaining > 0) {
          const spacingMs = computeDrainSpacingMs(randomFn, minSpacing, maxSpacing);
          await sleep(spacingMs);
        }
      }
    } finally {
      this.isDraining = false;
    }

    return { drainedCount, aborted };
  }
}
