/**
 * fleetLifecycle.ts — Canonical 7-Stage WhatsApp Fleet SIM Lifecycle Tracker
 * Pinpoints the exact stage where a SIM session stalls, drops, or fails to persist
 * across nodemon restarts, vault restores, Chromium launches, and graceful shutdowns.
 * AEG-042 (<350 lines) | TURING-RETURN-STATUS-022 | TURING-SEQUENCE-INDEX-025
 */

export type FleetLifecycleStage =
  | '1.SERVER_BOOT'
  | '2.VAULT_RESTORE'
  | '3.LOCK_HYGIENE'
  | '4.ENGINE_LAUNCH'
  | '5.AUTH_OR_PAIR'
  | '6.ACTIVE_HEARTBEAT'
  | '7.GRACEFUL_SHUTDOWN';

export type FleetStageOutcome = 'OK' | 'WARN' | 'FAIL';

export interface FleetLifecycleEvent {
  readonly sequenceIndex: number;
  readonly phoneDigits: string;
  readonly stage: FleetLifecycleStage;
  readonly outcome: FleetStageOutcome;
  readonly detail: string;
  readonly timestampIso: string;
}

export interface FleetLifecycleResult<T = FleetLifecycleEvent> {
  readonly ok: boolean;
  readonly status: string;
  readonly data?: T;
  readonly error?: string;
}

const MAX_EVENTS_PER_SIM = 25;

export class FleetLifecycleTracker {
  private readonly eventsBySim = new Map<string, FleetLifecycleEvent[]>();
  private globalSeq = 0;

  /**
   * 1. Record a deterministic stage transition for a SIM.
   */
  public recordStage(
    phoneDigits: string,
    stage: FleetLifecycleStage,
    outcome: FleetStageOutcome,
    detail: string,
  ): FleetLifecycleResult<FleetLifecycleEvent> {
    if (!phoneDigits.trim()) {
      return { ok: false, status: 'INVALID_PHONE_DIGITS', error: 'phoneDigits is required' };
    }
    const event: FleetLifecycleEvent = {
      sequenceIndex: ++this.globalSeq,
      phoneDigits,
      stage,
      outcome,
      detail,
      timestampIso: new Date().toISOString(),
    };
    const list = this.eventsBySim.get(phoneDigits) ?? [];
    list.push(event);
    if (list.length > MAX_EVENTS_PER_SIM) {
      list.shift();
    }
    this.eventsBySim.set(phoneDigits, list);
    return { ok: true, status: `${stage}:${outcome}`, data: event };
  }

  /**
   * 2. Return the latest stage & full recent trail for one SIM.
   */
  public getSimTrail(phoneDigits: string): FleetLifecycleResult<readonly FleetLifecycleEvent[]> {
    const trail = this.eventsBySim.get(phoneDigits) ?? [];
    return { ok: true, status: trail.length > 0 ? 'FOUND' : 'EMPTY', data: trail };
  }

  /**
   * 3. Return the last known stage for every tracked SIM (for /fleet/health diagnostics).
   */
  public getFleetStageSummary(): Record<string, FleetLifecycleEvent | null> {
    const summary: Record<string, FleetLifecycleEvent | null> = {};
    for (const [phoneDigits, list] of this.eventsBySim.entries()) {
      summary[phoneDigits] = list.length > 0 ? list[list.length - 1] : null;
    }
    return summary;
  }
}

export const fleetLifecycleTracker = new FleetLifecycleTracker();
