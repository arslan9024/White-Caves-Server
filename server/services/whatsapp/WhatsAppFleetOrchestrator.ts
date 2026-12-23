import {
  computeFleetTelemetry,
  isGhostSimEntry,
  reconcileFleetRegistry,
  type FleetSimEntity,
  type FleetTelemetrySummary,
  type LiveSessionInput,
  type PersistedSimInput,
} from './fleetState.fp.js';
import {
  FleetFaultOrchestratorService,
  type RecoverSimResult,
} from './faults/fleetFaultOrchestrator.service.js';
import type { WhatsAppFaultCode } from './faults/faultTaxonomy.fp.js';

export interface FleetSnapshotPayload {
  sims: FleetSimEntity[];
  telemetry: FleetTelemetrySummary;
  timestamp: number;
}

export interface FleetSocketBroadcaster {
  emit(event: string, payload: unknown): void;
}

export interface AtomicPairingLockResult {
  ok: boolean;
  simId: string;
  sessionId: string;
  error?: string;
}

export class WhatsAppFleetOrchestrator {
  private registryMap = new Map<string, FleetSimEntity>();
  private readonly simToSession = new Map<string, string>();
  private readonly sessionToSim = new Map<string, string>();
  public readonly faultOrchestrator: FleetFaultOrchestratorService;

  constructor(
    private readonly broadcaster?: FleetSocketBroadcaster,
    relaunchClient: (simId: string) => Promise<void> = async () => {},
  ) {
    this.faultOrchestrator = new FleetFaultOrchestratorService({
      relaunchClient,
      emitSocket: (event, payload) => this.broadcaster?.emit(event, payload),
      getSimsMap: () => {
        const map = new Map<string, { simId: string; lastHeartbeatMs: number | null; status?: string }>();
        for (const [id, sim] of this.registryMap.entries()) {
          map.set(id, {
            simId: id,
            lastHeartbeatMs: sim.lastHeartbeatAt ?? null,
            status: sim.status,
          });
        }
        return map;
      },
    });
  }

  public async handleSessionDisconnect(
    simId: string,
    reason: string | number,
    err?: Error,
  ): Promise<RecoverSimResult> {
    return this.faultOrchestrator.handleDisconnect(simId, reason, err);
  }

  public async recoverSim(
    simId: string,
    faultCode: WhatsAppFaultCode,
  ): Promise<RecoverSimResult> {
    return this.faultOrchestrator.recoverSim(simId, faultCode);
  }

  public bindPairingLock(
    simId: string,
    sessionId: string,
    nowMs: number = Date.now(),
  ): AtomicPairingLockResult {
    if (isGhostSimEntry(simId)) {
      return { ok: false, simId, sessionId, error: 'INVALID_SIM_ID' };
    }
    const existingSession = this.simToSession.get(simId);
    if (existingSession && existingSession !== sessionId) {
      this.sessionToSim.delete(existingSession);
    }
    this.simToSession.set(simId, sessionId);
    this.sessionToSim.set(sessionId, simId);

    const existing = this.registryMap.get(simId);
    if (existing) {
      this.registryMap.set(simId, {
        ...existing,
        status: 'PAIRING',
        lastHeartbeatAt: nowMs,
      });
      this.broadcastSnapshot(nowMs);
    }

    return { ok: true, simId, sessionId };
  }

  public markSessionReady(
    sessionId: string,
    phoneMasked?: string,
    nowMs: number = Date.now(),
  ): FleetSimEntity | null {
    const simId = this.sessionToSim.get(sessionId);
    if (!simId) return null;

    const current = this.registryMap.get(simId);
    if (!current) return null;

    const updated: FleetSimEntity = {
      ...current,
      status: 'READY',
      deviceLinked: true,
      phoneMasked:
        phoneMasked && !isGhostSimEntry(simId, phoneMasked)
          ? phoneMasked
          : current.phoneMasked,
      connectedAt: nowMs,
      lastHeartbeatAt: nowMs,
    };

    this.registryMap.set(simId, updated);
    this.broadcastSnapshot(nowMs);
    return updated;
  }

  public reconcile(
    liveSessions: readonly LiveSessionInput[],
    persistedSims: readonly PersistedSimInput[],
    nowMs: number = Date.now(),
  ): FleetSnapshotPayload {
    const hydratedSessions = liveSessions.map((session) => ({
      ...session,
      simId: session.simId ?? this.sessionToSim.get(session.sessionId),
    }));

    const result = reconcileFleetRegistry(
      this.registryMap,
      hydratedSessions,
      persistedSims,
      nowMs,
    );
    this.registryMap = result.registryMap;

    const snapshot: FleetSnapshotPayload = {
      sims: result.sims,
      telemetry: result.telemetry,
      timestamp: nowMs,
    };
    this.broadcaster?.emit('whatsapp:fleet:snapshot', snapshot);
    return snapshot;
  }

  public getSnapshot(nowMs: number = Date.now()): FleetSnapshotPayload {
    const sims = Array.from(this.registryMap.values()).sort(
      (a, b) => a.slotIndex - b.slotIndex,
    );
    return {
      sims,
      telemetry: computeFleetTelemetry(sims),
      timestamp: nowMs,
    };
  }

  private broadcastSnapshot(nowMs: number): void {
    this.broadcaster?.emit('whatsapp:fleet:snapshot', this.getSnapshot(nowMs));
  }
}
