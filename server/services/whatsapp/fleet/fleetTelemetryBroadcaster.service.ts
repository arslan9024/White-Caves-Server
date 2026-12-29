/**
 * fleetTelemetryBroadcaster.service.ts — Throttled (1Hz max) Socket.io broadcaster
 * for `fleet:health`, `whatsapp:session:recovery`, `whatsapp:fleet:roles:update`,
 * and `whatsapp:fleet:roles:presets:update` events.
 * AEG-042 (<350 lines) | AEG-043-P (masked payloads)
 */

import { getSocketServer } from '../../socketServer.js';
import { scrubAdminFleetPayload } from '../../socketAuth.fp.js';
import { maskMsisdnAeg043p } from './fleetCanonicalIndex.fp.js';
import type { FleetSimRoleDTO, WhatsAppFleetRolePresetDTO } from './fleetRoles.types.js';
import {
  buildFleetHealthSnapshot,
  buildSessionRecoveryEvent,
  type FleetHealthSnapshot,
  type FleetSimHealthEntry,
  type RecoveryTierEvent,
} from './fleetTelemetryPayload.fp.js';

const MIN_EMIT_INTERVAL_MS = 1000; // 1Hz max
export const FLEET_TELEMETRY_ROOMS = ['crm', 'admin:fleet'] as const;

export function emitFleetSocketEvent(event: string, payload: unknown): void {
  try {
    const safePayload = scrubAdminFleetPayload(payload);
    const sock = getSocketServer() as unknown as {
      emit?: (ev: string, data: unknown) => void;
      getIO?: () => {
        to?: (room: string) => { emit?: (ev: string, data: unknown) => void };
        emit?: (ev: string, data: unknown) => void;
      } | null;
    } | null;
    const io = typeof sock?.getIO === 'function' ? sock.getIO() : null;
    if (typeof io?.to === 'function') {
      // AEG-043-P & AEG-044: Scope fleet telemetry to authenticated CRM/admin rooms
      for (const room of FLEET_TELEMETRY_ROOMS) {
        io.to(room)?.emit?.(event, safePayload);
      }
    } else if (typeof io?.emit === 'function') {
      io.emit(event, safePayload);
    } else if (typeof sock?.emit === 'function') {
      sock.emit(event, safePayload);
    }
  } catch {
    // Socket server may not be initialized in unit tests
  }
}

export class FleetTelemetryBroadcaster {
  private lastEmitAtMs = 0;
  private snapshotGeneration = 0;
  private readonly pairingGenerations = new Map<string, number>();
  private lastSnapshot: FleetHealthSnapshot | null = null;

  public nextPairingGeneration(phoneDigits: string): number {
    const next = (this.pairingGenerations.get(phoneDigits) ?? 0) + 1;
    this.pairingGenerations.set(phoneDigits, next);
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
    nowMs = Date.now(),
  ): FleetHealthSnapshot | null {
    if (!force && nowMs - this.lastEmitAtMs < MIN_EMIT_INTERVAL_MS) {
      return null;
    }
    this.lastEmitAtMs = nowMs;
    this.snapshotGeneration += 1;
    const snapshot = buildFleetHealthSnapshot(
      entries,
      this.snapshotGeneration,
      new Date(nowMs).toISOString(),
    );
    this.lastSnapshot = snapshot;

    emitFleetSocketEvent('fleet:health', snapshot);
    emitFleetSocketEvent('whatsapp:fleet:update', snapshot);

    return snapshot;
  }

  /**
   * Emits a structured `whatsapp:session:recovery` event with monotonic pairingGeneration.
   */
  public emitSessionRecovery(params: {
    phoneDigits: string;
    tier: RecoveryTierEvent;
    detail?: string;
  }): void {
    const pairingGeneration = this.nextPairingGeneration(params.phoneDigits);
    const event = buildSessionRecoveryEvent({
      phoneDigits: params.phoneDigits,
      tier: params.tier,
      pairingGeneration,
      detail: params.detail,
    });

    emitFleetSocketEvent('whatsapp:session:recovery', event);
  }

  /**
   * Emits an AEG-043-P masked `whatsapp:fleet:roles:update` event.
   */
  public emitFleetRoleUpdate(role: FleetSimRoleDTO): {
    readonly sim: FleetSimRoleDTO;
    readonly phoneDigits: string;
    readonly maskedMsisdn: string;
    readonly updatedAt: string;
  } {
    const safeRole: FleetSimRoleDTO = {
      ...role,
      maskedMsisdn: maskMsisdnAeg043p(role.maskedMsisdn || role.phoneDigits),
    };
    const payload = {
      sim: safeRole,
      phoneDigits: safeRole.phoneDigits,
      maskedMsisdn: safeRole.maskedMsisdn,
      updatedAt: safeRole.updatedAt,
    };
    emitFleetSocketEvent('whatsapp:fleet:roles:update', payload);
    return payload;
  }

  /**
   * Emits `whatsapp:fleet:roles:presets:update` whenever custom presets are created or deleted.
   */
  public emitFleetRolesPresetsUpdate(presets: readonly WhatsAppFleetRolePresetDTO[]): {
    readonly presets: WhatsAppFleetRolePresetDTO[];
    readonly updatedAt: string;
  } {
    const payload = {
      presets: [...presets],
      updatedAt: new Date().toISOString(),
    };
    emitFleetSocketEvent('whatsapp:fleet:roles:presets:update', payload);
    return payload;
  }
}

export const fleetTelemetryBroadcaster = new FleetTelemetryBroadcaster();
