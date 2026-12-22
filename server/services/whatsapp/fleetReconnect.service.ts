/**
 * fleetReconnect.service.ts — Teardown-First Reconnect Orchestrator for WhatsApp SIMs.
 * Enforces per-SIM mutex, graceful browser close with 5s timeout, stale Chromium
 * lockfile cleanup, AUTH_EXPIRED detection, and automatic Vault Snapshot on READY.
 * AEG-042 (<350 lines) | AEG-043-P (No raw credentials/PII in logs)
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  FLEET_RUNTIME_STATES,
  RECONNECT_DEFAULTS,
  type FleetRuntimeState,
} from './fleetReconnect.constants.js';
import {
  buildSessionDirPath,
  reconcileSimRuntimeState,
} from './sessionLockCleaner.service.js';
import {
  copySnapshotWithRetry,
  purgeStaleChromiumLocks,
  selectNewestValidBackupSnapshot,
  terminateOrphanedChromiumForSession,
  validateSessionDirIntegrity,
} from './sessionRecovery.service.js';

export interface ReconnectOptions {
  forceFreshPair?: boolean;
  backupsRoot?: string;
  emitTransition?: (payload: { simId: string; state: string; timestamp: string }) => void;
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
      terminateOrphanedChromiumForSession(sessionDir);
      const lockResult = purgeStaleChromiumLocks(sessionDir);

      if (!options.forceFreshPair) {
        const integrity = validateSessionDirIntegrity(sessionDir);
        if (!integrity.valid) {
          const backupsRoot = options.backupsRoot ?? path.resolve(authRoot, '..', '.wwebjs_auth_backups');
          const snapshot = selectNewestValidBackupSnapshot(backupsRoot, simId);
          if (snapshot) {
            copySnapshotWithRetry(snapshot.fullPath, sessionDir);
            purgeStaleChromiumLocks(sessionDir);
          }
        }
      }

      options.emitTransition?.({
        simId,
        state: 'INITIALIZING',
        timestamp: new Date().toISOString(),
      });

      const initResult = await worker.reinitialize({
        forceFreshPair: Boolean(options.forceFreshPair),
      });

      if (initResult.phoneUnlinked) {
        this.simStates.set(simId, FLEET_RUNTIME_STATES.AUTH_EXPIRED);
        options.emitTransition?.({
          simId,
          state: 'NEEDS_PAIRING',
          timestamp: new Date().toISOString(),
        });
        return {
          simId,
          state: FLEET_RUNTIME_STATES.AUTH_EXPIRED,
          cleanedLocks: lockResult.removed,
          vaultSnapshotted: false,
          durationMs: Date.now() - startedAt,
          pairingRequired: true,
        };
      }

      if (initResult.ready) {
        options.emitTransition?.({
          simId,
          state: 'AUTHENTICATED',
          timestamp: new Date().toISOString(),
        });
        this.simStates.set(simId, FLEET_RUNTIME_STATES.READY);
        options.emitTransition?.({
          simId,
          state: 'READY',
          timestamp: new Date().toISOString(),
        });
        const vaultSnapshotted = worker.snapshotVault
          ? await worker.snapshotVault().catch(() => false)
          : false;
        return {
          simId,
          state: FLEET_RUNTIME_STATES.READY,
          cleanedLocks: lockResult.removed,
          vaultSnapshotted,
          durationMs: Date.now() - startedAt,
          pairingRequired: false,
        };
      }

      this.simStates.set(simId, FLEET_RUNTIME_STATES.PAIRING);
      options.emitTransition?.({
        simId,
        state: 'NEEDS_PAIRING',
        timestamp: new Date().toISOString(),
      });
      return {
        simId,
        state: FLEET_RUNTIME_STATES.PAIRING,
        cleanedLocks: lockResult.removed,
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
