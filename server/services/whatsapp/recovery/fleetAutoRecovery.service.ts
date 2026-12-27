/**
 * sequenceIndex: 1.1.8.1.1.1419.1.3.4 — Linda WhatsApp Fleet · Recover · Service
 * fleetAutoRecovery.service.ts — Event-driven, sequential (1-at-a-time) fleet auto-recovery.
 * Zero background polling; bounded by circuit breaker.
 * AEG-042 (<350 lines, OOP) | TURING-RETURN-STATUS-022
 */

import { STAGGER_DELAY_MS } from './fleetAutoRecovery.constants.js';
import { evaluateAutoRecoveryDecision } from './fleetAutoRecovery.fp.js';
import type {
  AutoRecoveryAttemptState,
  AutoRecoveryDeps,
  AutoRecoveryTrigger,
} from './fleetAutoRecovery.types.js';

export interface EnqueueRecoveryResult {
  readonly ok: boolean;
  readonly status: 'QUEUED' | 'ALREADY_QUEUED' | 'SKIPPED_CIRCUIT_OPEN';
}

export class FleetAutoRecoveryService {
  private readonly states = new Map<string, AutoRecoveryAttemptState>();
  private readonly queue: string[] = [];
  private readonly queuedSet = new Set<string>();
  private draining = false;

  constructor(private readonly deps: AutoRecoveryDeps) {}

  public onBoot(pairedSimIds: readonly string[]): void {
    for (const simId of pairedSimIds) {
      this.enqueue(simId, 'SERVER_BOOT');
    }
  }

  public onFaultEvent(simId: string, trigger: AutoRecoveryTrigger): EnqueueRecoveryResult {
    return this.enqueue(simId, trigger);
  }

  public resetSim(simId: string): void {
    this.states.delete(simId);
  }

  public enqueue(simId: string, trigger: AutoRecoveryTrigger): EnqueueRecoveryResult {
    if (this.queuedSet.has(simId)) {
      return { ok: true, status: 'ALREADY_QUEUED' };
    }
    const decision = evaluateAutoRecoveryDecision(this.states.get(simId));
    if (!decision.shouldRecover) {
      this.deps.logger?.warn(`[AutoRecovery] Skipping ${simId} (${trigger}): ${decision.reason}`);
      return { ok: false, status: 'SKIPPED_CIRCUIT_OPEN' };
    }
    this.queuedSet.add(simId);
    this.queue.push(simId);
    void this.drainQueue();
    return { ok: true, status: 'QUEUED' };
  }

  private async drainQueue(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.queue.length > 0) {
        const simId = this.queue.shift();
        if (!simId) continue;
        this.queuedSet.delete(simId);

        const prev = this.states.get(simId);
        const decision = evaluateAutoRecoveryDecision(prev);
        if (!decision.shouldRecover) continue;

        if (decision.delayMs > 0) {
          await new Promise((r) => setTimeout(r, decision.delayMs));
        }

        const recovered = await this.deps.recoverSim(simId).catch(() => false);
        if (recovered) {
          this.states.delete(simId);
          this.deps.logger?.info(`[AutoRecovery] Recovered ${simId} on attempt ${decision.nextAttempt}`);
        } else {
          const nextAttempts = decision.nextAttempt;
          this.states.set(simId, {
            attempts: nextAttempts,
            lastAttemptAtMs: Date.now(),
            circuitOpen: nextAttempts >= 2,
          });
        }

        if (this.queue.length > 0) {
          await new Promise((r) => setTimeout(r, STAGGER_DELAY_MS));
        }
      }
    } finally {
      this.draining = false;
    }
  }
}
