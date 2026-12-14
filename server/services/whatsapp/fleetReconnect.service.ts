/**
 * fleetReconnect.service.ts — Teardown-First Reconnect Orchestrator for WhatsApp SIMs.
 * Enforces per-SIM mutex, graceful browser close with 5s timeout, stale Chromium
 * lockfile cleanup, AUTH_EXPIRED detection, and automatic Vault Snapshot on READY.
 * AEG-042 (<350 lines) | AEG-043-P (No raw credentials/PII in logs)
 */

import {
  FLEET_RUNTIME_STATES,
  RECONNECT_DEFAULTS,
  type FleetRuntimeState,
} from './fleetReconnect.constants.js';
import {
  buildSessionDirPath,
  cleanStaleSessionLocks,
  reconcileSimRuntimeState,
} from './sessionLockCleaner.fp.js';

export interface ReconnectOptions {
  forceFreshPair?: boolean;
}

export interface ReconnectResult {
  simId: string;
  state: FleetRuntimeState;
  cleanedLocks: string[];
  vaultSnapshotted: boolean;
  durationMs: number;
  pairingRequired: boolean;
  error?: string;
}

export interface SimWorkerHandle {
  closeBrowser?: () => Promise<void>;
  reinitialize: (opts: { forceFreshPair: boolean }) => Promise<{
    ready: boolean;
    phoneUnlinked?: boolean;
  }>;
  snapshotVault?: () => Promise<boolean>;
}

export class FleetReconnectService {
  private readonly activeLocks = new Set<string>();
  private readonly simStates = new Map<string, FleetRuntimeState>();

  public getSimState(simId: string): FleetRuntimeState {
    return this.simStates.get(simId) ?? FLEET_RUNTIME_STATES.DISCONNECTED;
  }

  public reconcileState(
    simId: string,
    params: {
      dbPaired: boolean;
      liveSocketReady: boolean;
      phoneUnlinked: boolean;
      underReview?: boolean;
    },
  ): FleetRuntimeState {
    const state = reconcileSimRuntimeState(params);
    this.simStates.set(simId, state);
    return state;
  }

  public async reconnectSim(
    simId: string,
    authRoot: string,
    worker: SimWorkerHandle,
    options: ReconnectOptions = {},
  ): Promise<ReconnectResult> {
    const startedAt = Date.now();
    if (this.activeLocks.has(simId)) {
      return {
        simId,
        state: FLEET_RUNTIME_STATES.RECONNECTING,
        cleanedLocks: [],
        vaultSnapshotted: false,
        durationMs: 0,
        pairingRequired: false,
        error: 'Reconnect already in progress for this SIM',
      };
    }

    this.activeLocks.add(simId);
    this.simStates.set(simId, FLEET_RUNTIME_STATES.RECONNECTING);

    try {
      if (worker.closeBrowser) {
        await Promise.race([
          worker.closeBrowser(),
          new Promise<void>((resolve) =>
            setTimeout(resolve, RECONNECT_DEFAULTS.BROWSER_CLOSE_TIMEOUT_MS),
          ),
        ]).catch(() => undefined);
      }

      const sessionDir = buildSessionDirPath(authRoot, simId);
      const lockResult = cleanStaleSessionLocks(sessionDir);

      const initResult = await worker.reinitialize({
        forceFreshPair: Boolean(options.forceFreshPair),
      });

      if (initResult.phoneUnlinked) {
        this.simStates.set(simId, FLEET_RUNTIME_STATES.AUTH_EXPIRED);
        return {
          simId,
          state: FLEET_RUNTIME_STATES.AUTH_EXPIRED,
          cleanedLocks: lockResult.cleaned,
          vaultSnapshotted: false,
          durationMs: Date.now() - startedAt,
          pairingRequired: true,
        };
      }

      if (initResult.ready) {
        this.simStates.set(simId, FLEET_RUNTIME_STATES.READY);
        const vaultSnapshotted = worker.snapshotVault
          ? await worker.snapshotVault().catch(() => false)
          : false;
        return {
          simId,
          state: FLEET_RUNTIME_STATES.READY,
          cleanedLocks: lockResult.cleaned,
          vaultSnapshotted,
          durationMs: Date.now() - startedAt,
          pairingRequired: false,
        };
      }

      this.simStates.set(simId, FLEET_RUNTIME_STATES.PAIRING);
      return {
        simId,
        state: FLEET_RUNTIME_STATES.PAIRING,
        cleanedLocks: lockResult.cleaned,
        vaultSnapshotted: false,
        durationMs: Date.now() - startedAt,
        pairingRequired: true,
      };
    } catch (err) {
      this.simStates.set(simId, FLEET_RUNTIME_STATES.PAIRED_STALE);
      return {
        simId,
        state: FLEET_RUNTIME_STATES.PAIRED_STALE,
        cleanedLocks: [],
        vaultSnapshotted: false,
        durationMs: Date.now() - startedAt,
        pairingRequired: false,
        error: err instanceof Error ? err.message : 'Reconnect failed',
      };
    } finally {
      this.activeLocks.delete(simId);
    }
  }
}

export const fleetReconnectService = new FleetReconnectService();
