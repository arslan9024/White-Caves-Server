/**
 * fleetTelemetryBroadcaster.service.ts — Throttled (1Hz max) Socket.io broadcaster
 * for `fleet:health` and `whatsapp:session:recovery` events.
 * AEG-042 (<350 lines) | AEG-043-P (masked payloads)
 */

import { getSocketServer } from '../../socketServer.js';
import {
  buildFleetHealthSnapshot,
  buildSessionRecoveryEvent,
  type FleetHealthSnapshot,
  type FleetSimHealthEntry,
  type RecoveryTierEvent,
} from './fleetTelemetryPayload.fp.js';

const MIN_EMIT_INTERVAL_MS = 1000; // 1Hz max

export class FleetTelemetryBroadcaster {
  private lastEmitAtMs = 0;
  private snapshotGeneration = 0;
  private readonly pairingGenerations = new Map<string, number>();
  private lastSnapshot: FleetHealthSnapshot | null = null;

  public nextPairingGeneration(simId: string): number {
    const next = (this.pairingGenerations.get(simId) ?? 0) + 1;
    this.pairingGenerations.set(simId, next);
    return next;
  }

  public getLastSnapshot(): FleetHealthSnapshot | null {
    return this.lastSnapshot;
  }

  /**
   * Emits `fleet:health` throttled to at most 1Hz unless `force` is true.
   */
  public emitFleetHealth(
    entries: FleetSimHealthEntry[],
    force = false,
    nowMs = Date.now()
  ): FleetHealthSnapshot | null {
    if (!force && nowMs - this.lastEmitAtMs < MIN_EMIT_INTERVAL_MS) {
      return null;
    }
    this.lastEmitAtMs = nowMs;
    this.snapshotGeneration += 1;
    const snapshot = buildFleetHealthSnapshot(
      entries,
      this.snapshotGeneration,
      new Date(nowMs).toISOString()
    );
    this.lastSnapshot = snapshot;

    try {
      const sock = getSocketServer() as unknown as {
        emit?: (event: string, payload: unknown) => void;
      } | null;
      sock?.emit?.('fleet:health', snapshot);
      sock?.emit?.('whatsapp:fleet:update', snapshot);
    } catch {
      // Socket server may not be initialized in unit tests
    }

    return snapshot;
  }

  /**
   * Emits a structured `whatsapp:session:recovery` event with monotonic pairingGeneration.
   */
  public emitSessionRecovery(params: {
    simId: string;
    tier: RecoveryTierEvent;
    detail?: string;
  }): void {
    const pairingGeneration = this.nextPairingGeneration(params.simId);
    const event = buildSessionRecoveryEvent({
      simId: params.simId,
      tier: params.tier,
      pairingGeneration,
      detail: params.detail,
    });

    try {
      const sock = getSocketServer() as unknown as {
        emit?: (event: string, payload: unknown) => void;
      } | null;
      sock?.emit?.('whatsapp:session:recovery', event);
    } catch {
      // Socket server may not be initialized in unit tests
    }
  }
}

export const fleetTelemetryBroadcaster = new FleetTelemetryBroadcaster();
