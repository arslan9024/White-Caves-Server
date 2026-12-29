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
  phoneDigits: string;
  sessionId: string;
  error?: string;
}

export class WhatsAppFleetOrchestrator {
  private registryMap = new Map<string, FleetSimEntity>();
  private readonly phoneToSession = new Map<string, string>();
  private readonly sessionToPhone = new Map<string, string>();
  public readonly faultOrchestrator: FleetFaultOrchestratorService;

  constructor(
    private readonly broadcaster?: FleetSocketBroadcaster,
    relaunchClient: (phoneDigits: string) => Promise<void> = async () => {},
  ) {
    this.faultOrchestrator = new FleetFaultOrchestratorService({
      relaunchClient,
      emitSocket: (event, payload) => this.broadcaster?.emit(event, payload),
      getSimsMap: (() => {
        const map = new Map<string, { phoneDigits: string; lastHeartbeatMs: number | null; status?: string }>();
        for (const [id, sim] of this.registryMap.entries()) {
          map.set(id, {
            phoneDigits: id,
            lastHeartbeatMs: sim.lastHeartbeatAt ?? null,
            status: sim.status,
          });
        }
        return map;
      }) as unknown as ConstructorParameters<typeof FleetFaultOrchestratorService>[0]['getSimsMap'],
    });
  }

  public async handleSessionDisconnect(
    phoneDigits: string,
    reason: string | number,
    err?: Error,
  ): Promise<RecoverSimResult> {
    return this.faultOrchestrator.handleDisconnect(phoneDigits, reason, err);
  }

  public async recoverSim(
    phoneDigits: string,
    faultCode: WhatsAppFaultCode,
  ): Promise<RecoverSimResult> {
    return this.faultOrchestrator.recoverSim(phoneDigits, faultCode);
  }

  public bindPairingLock(
    phoneDigits: string,
    sessionId: string,
    nowMs: number = Date.now(),
  ): AtomicPairingLockResult {
    if (isGhostSimEntry(phoneDigits)) {
      return { ok: false, phoneDigits, sessionId, error: 'INVALID_PHONE_DIGITS' };
    }
    const existingSession = this.phoneToSession.get(phoneDigits);
    if (existingSession && existingSession !== sessionId) {
      this.sessionToPhone.delete(existingSession);
    }
    this.phoneToSession.set(phoneDigits, sessionId);
    this.sessionToPhone.set(sessionId, phoneDigits);

    const existing = this.registryMap.get(phoneDigits);
    if (existing) {
      this.registryMap.set(phoneDigits, {
        ...existing,
        status: 'PAIRING',
        lastHeartbeatAt: nowMs,
      });
      this.broadcastSnapshot(nowMs);
    }

    return { ok: true, phoneDigits, sessionId };
  }

  public markSessionReady(
    sessionId: string,
    phoneMasked?: string,
    nowMs: number = Date.now(),
  ): FleetSimEntity | null {
    const phoneDigits = this.sessionToPhone.get(sessionId);
    if (!phoneDigits) return null;

    const current = this.registryMap.get(phoneDigits);
    if (!current) return null;

    const updated: FleetSimEntity = {
      ...current,
      status: 'READY',
      deviceLinked: true,
      phoneMasked:
        phoneMasked && !isGhostSimEntry(phoneDigits, phoneMasked)
          ? phoneMasked
          : current.phoneMasked,
      connectedAt: nowMs,
      lastHeartbeatAt: nowMs,
    };

    this.registryMap.set(phoneDigits, updated);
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
      phoneDigits: session.phoneDigits ?? this.sessionToPhone.get(session.sessionId),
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
