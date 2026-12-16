/**
 * fleetProbation.service.ts — Stateful per-SIM probation & pacing coordinator.
 * Emits masked `whatsapp:probation:transition` Socket.io events on state changes.
 * AEG-042 (<350 lines) | AEG-043-P (masked payloads) | AEG-046 (OOP/FP)
 */

import { getSocketServer } from '../../socketServer.js';
import { logger } from '../../../utils/logger.js';
import { maskPhoneLast4 } from './fleetTelemetryPayload.fp.js';
import {
  computeDynamicQuotaSpreadMs,
  evaluateProbationTransition,
  PROBATION_RECOVERY_CLEAN_SENDS,
  resolveDailyLimit,
  type PacingMode,
  type ProbationEvent,
  type SimProbationState,
} from './fleetPacingProbation.fp.js';

export interface MaskedProbationTransitionEvent {
  readonly simId: string;
  readonly fromMode: PacingMode;
  readonly toMode: PacingMode;
  readonly dailyLimit: 40 | 20 | 0;
  readonly consecutiveCleanSends: number;
  readonly recoveryThreshold: 15;
  readonly timestamp: string;
}

class FleetProbationService {
  private readonly states = new Map<string, SimProbationState>();

  private normalizeKey(simId: string): string {
    return simId.replace(/\D/g, '') || simId;
  }

  public getSimState(simId: string, defaultMode: PacingMode = 'STANDARD'): SimProbationState {
    const key = this.normalizeKey(simId);
    const existing = this.states.get(key);
    if (existing) return existing;

    const initial: SimProbationState = {
      pacingMode: defaultMode,
      sentToday: 0,
      dailyLimit: resolveDailyLimit(defaultMode),
      consecutiveCleanSends: 0,
      recoveryThreshold: PROBATION_RECOVERY_CLEAN_SENDS,
      nextEligibleAtMs: Date.now(),
    };
    this.states.set(key, initial);
    return initial;
  }

  public recordEvent(simId: string, event: ProbationEvent): SimProbationState {
    const key = this.normalizeKey(simId);
    const current = this.getSimState(simId);
    const result = evaluateProbationTransition(current, event);
    let nextState = result.nextState;

    if (event.type === 'ACK_CONFIRMED' && (event.ack ?? 0) >= 1) {
      const sentToday = current.sentToday + 1;
      const pacing = computeDynamicQuotaSpreadMs({
        sentToday,
        dailyLimit: nextState.dailyLimit,
        pacingMode: nextState.pacingMode,
        nowMs: event.nowMs,
      });
      nextState = {
        ...nextState,
        sentToday,
        nextEligibleAtMs: pacing.nextEligibleAtMs,
      };
    }

    this.states.set(key, nextState);

    if (result.transitioned) {
      const maskedSim = maskPhoneLast4(simId);
      const payload: MaskedProbationTransitionEvent = {
        simId: maskedSim,
        fromMode: result.fromMode,
        toMode: result.toMode,
        dailyLimit: nextState.dailyLimit,
        consecutiveCleanSends: nextState.consecutiveCleanSends,
        recoveryThreshold: PROBATION_RECOVERY_CLEAN_SENDS,
        timestamp: new Date().toISOString(),
      };
      logger.info(
        `[FleetProbation] ${maskedSim} transitioned ${result.fromMode} -> ${result.toMode} (dailyLimit=${nextState.dailyLimit})`
      );
      try {
        const sock = getSocketServer() as unknown as {
          emit?: (ev: string, data: unknown) => void;
        } | null;
        sock?.emit?.('whatsapp:probation:transition', payload);
      } catch {
        // Socket server may not be initialized in unit tests
      }
    }

    return nextState;
  }

  public resetForTests(): void {
    this.states.clear();
  }
}

export const fleetProbationService = new FleetProbationService();
