/**
 * masterScheduleGuard.service.ts — Stateful OOP guard for session-master
 * 08:00–20:00 GST duty hours, silent off-hours inbound queueing, and
 * randomized 30s–120s wake-up warm-up delay.
 * AEG-042 (<350 lines) | AEG-046 (OOP service) | AEG-043-P (masked IDs)
 */

import {
  computeWakeUpWarmUpDelayMs,
  evaluateMasterSchedule,
  loadMasterScheduleConfigFromEnv,
  type MasterScheduleConfig,
  type MasterScheduleEvaluation,
} from './masterSchedulePolicy.fp.js';
import { maskPhoneLast4 } from './fleet/fleetTelemetryPayload.fp.js';

export interface QueuedOffHoursInbound {
  readonly maskedFrom: string;
  readonly receivedAt: string;
  readonly preview: string;
  readonly from?: string;
  readonly replyMessage?: string;
}

export interface MasterScheduleStatusSnapshot extends MasterScheduleEvaluation {
  readonly queuedOffHoursInboundCount: number;
  readonly isWarmingUp: boolean;
  readonly warmUpRemainingMs: number;
}

export class MasterScheduleGuardService {
  private wasWorkAllowed: boolean | null = null;
  private warmUpUntilMs = 0;
  private readonly offHoursInboundQueue: QueuedOffHoursInbound[] = [];
  private readonly transitionListeners = new Set<() => void>();

  constructor(
    private readonly getConfig: () => MasterScheduleConfig = () => loadMasterScheduleConfigFromEnv(),
    private readonly nowFn: () => number = () => Date.now(),
    private readonly randomFn: () => number = () => Math.random(),
  ) {}

  public evaluate(): MasterScheduleEvaluation {
    const nowMs = this.nowFn();
    const evaluation = evaluateMasterSchedule(nowMs, this.getConfig());

    if (this.wasWorkAllowed === false && evaluation.isWorkAllowed) {
      const delayMs = computeWakeUpWarmUpDelayMs(this.randomFn, this.getConfig());
      this.warmUpUntilMs = nowMs + delayMs;
      for (const listener of this.transitionListeners) {
        listener();
      }
    } else if (!evaluation.isWorkAllowed) {
      this.warmUpUntilMs = 0;
    }

    this.wasWorkAllowed = evaluation.isWorkAllowed;
    return evaluation;
  }

  public canSendOutbound(): boolean {
    const nowMs = this.nowFn();
    const evaluation = this.evaluate();
    if (!evaluation.isWorkAllowed) return false;
    return nowMs >= this.warmUpUntilMs;
  }

  /**
   * Returns true if inbound auto-reply is permitted.
   * During off-hours (!isWorkAllowed), returns false and silently queues the
   * masked inbound event for follow-up when ACTIVE_WORK resumes.
   */
  public shouldAutoReplyInbound(
    from: string,
    bodyPreview = '',
    replyMessage?: string,
  ): boolean {
    const evaluation = this.evaluate();
    if (!evaluation.isWorkAllowed) {
      const maskedFrom = maskPhoneLast4(from);
      this.offHoursInboundQueue.push({
        maskedFrom,
        receivedAt: new Date(this.nowFn()).toISOString(),
        preview: bodyPreview.slice(0, 60),
        from,
        replyMessage,
      });
      if (this.offHoursInboundQueue.length > 500) {
        this.offHoursInboundQueue.shift();
      }
      return false;
    }
    return this.nowFn() >= this.warmUpUntilMs;
  }

  public shiftOffHoursInboundQueue(): QueuedOffHoursInbound | undefined {
    return this.offHoursInboundQueue.shift();
  }

  public requeueOffHoursInboundFront(item: QueuedOffHoursInbound): void {
    this.offHoursInboundQueue.unshift(item);
  }

  public onTransitionToActiveWork(listener: () => void): () => void {
    this.transitionListeners.add(listener);
    return () => {
      this.transitionListeners.delete(listener);
    };
  }

  public drainOffHoursInboundQueue(): QueuedOffHoursInbound[] {
    return this.offHoursInboundQueue.splice(0, this.offHoursInboundQueue.length);
  }

  public getScheduleStatusSnapshot(): MasterScheduleStatusSnapshot {
    const nowMs = this.nowFn();
    const evaluation = this.evaluate();
    const warmUpRemainingMs = Math.max(0, this.warmUpUntilMs - nowMs);
    return {
      ...evaluation,
      queuedOffHoursInboundCount: this.offHoursInboundQueue.length,
      isWarmingUp: evaluation.isWorkAllowed && warmUpRemainingMs > 0,
      warmUpRemainingMs,
    };
  }
}

export const masterScheduleGuard = new MasterScheduleGuardService();
