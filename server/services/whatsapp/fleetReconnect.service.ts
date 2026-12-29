/**
 * fleetReconnect.service.ts — Teardown-First Reconnect Orchestrator for WhatsApp lines.
 * Enforces per-line mutex, graceful browser close with 5s timeout, stale Chromium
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
  emitTransition?: (payload: { phoneDigits: string; state: string; timestamp: string }) => void;
}

export interface ReconnectResult {
  phoneDigits: string;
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

  public getSimState(phoneDigits: string): FleetRuntimeState {
    return this.simStates.get(phoneDigits) ?? FLEET_RUNTIME_STATES.DISCONNECTED;
  }

  public reconcileState(
    phoneDigits: string,
    params: {
      dbPaired: boolean;
      liveSocketReady: boolean;
      phoneUnlinked: boolean;
      underReview?: boolean;
    },
  ): FleetRuntimeState {
    const state = reconcileSimRuntimeState(params);
    this.simStates.set(phoneDigits, state);
    return state;
  }

  public async reconnectSim(
    phoneDigits: string,
    authRoot: string,
    worker: SimWorkerHandle,
    options: ReconnectOptions = {},
  ): Promise<ReconnectResult> {
    const startedAt = Date.now();
    if (this.activeLocks.has(phoneDigits)) {
      return {
        phoneDigits,
        state: FLEET_RUNTIME_STATES.RECONNECTING,
        cleanedLocks: [],
        vaultSnapshotted: false,
        durationMs: 0,
        pairingRequired: false,
        error: 'Reconnect already in progress for this line',
      };
    }

    this.activeLocks.add(phoneDigits);
    this.simStates.set(phoneDigits, FLEET_RUNTIME_STATES.RECONNECTING);

    try {
      if (worker.closeBrowser) {
        await Promise.race([
          worker.closeBrowser(),
          new Promise<void>((resolve) =>
            setTimeout(resolve, RECONNECT_DEFAULTS.BROWSER_CLOSE_TIMEOUT_MS),
          ),
        ]).catch(() => undefined);
      }

      const sessionDir = buildSessionDirPath(authRoot, phoneDigits);
      terminateOrphanedChromiumForSession(sessionDir);
      const lockResult = purgeStaleChromiumLocks(sessionDir);

      if (!options.forceFreshPair) {
        const integrity = validateSessionDirIntegrity(sessionDir);
        if (!integrity.valid) {
          const backupsRoot = options.backupsRoot ?? path.resolve(authRoot, '..', '.wwebjs_auth_backups');
          const snapshot = selectNewestValidBackupSnapshot(backupsRoot, phoneDigits);
          if (snapshot) {
            copySnapshotWithRetry(snapshot.fullPath, sessionDir);
            purgeStaleChromiumLocks(sessionDir);
          }
        }
      }

      options.emitTransition?.({
        phoneDigits,
        state: 'INITIALIZING',
        timestamp: new Date().toISOString(),
      });

      const initResult = await worker.reinitialize({
        forceFreshPair: Boolean(options.forceFreshPair),
      });

      if (initResult.phoneUnlinked) {
        this.simStates.set(phoneDigits, FLEET_RUNTIME_STATES.AUTH_EXPIRED);
        options.emitTransition?.({
          phoneDigits,
          state: 'NEEDS_PAIRING',
          timestamp: new Date().toISOString(),
        });
        return {
          phoneDigits,
          state: FLEET_RUNTIME_STATES.AUTH_EXPIRED,
          cleanedLocks: lockResult.removed,
          vaultSnapshotted: false,
          durationMs: Date.now() - startedAt,
          pairingRequired: true,
        };
      }

      if (initResult.ready) {
        options.emitTransition?.({
          phoneDigits,
          state: 'AUTHENTICATED',
          timestamp: new Date().toISOString(),
        });
        this.simStates.set(phoneDigits, FLEET_RUNTIME_STATES.READY);
        options.emitTransition?.({
          phoneDigits,
          state: 'READY',
          timestamp: new Date().toISOString(),
        });
        const vaultSnapshotted = worker.snapshotVault
          ? await worker.snapshotVault().catch(() => false)
          : false;
        return {
          phoneDigits,
          state: FLEET_RUNTIME_STATES.READY,
          cleanedLocks: lockResult.removed,
          vaultSnapshotted,
          durationMs: Date.now() - startedAt,
          pairingRequired: false,
        };
      }

      this.simStates.set(phoneDigits, FLEET_RUNTIME_STATES.PAIRING);
      options.emitTransition?.({
        phoneDigits,
        state: 'NEEDS_PAIRING',
        timestamp: new Date().toISOString(),
      });
      return {
        phoneDigits,
        state: FLEET_RUNTIME_STATES.PAIRING,
        cleanedLocks: lockResult.removed,
        vaultSnapshotted: false,
        durationMs: Date.now() - startedAt,
        pairingRequired: true,
      };
    } catch (err) {
      this.simStates.set(phoneDigits, FLEET_RUNTIME_STATES.PAIRED_STALE);
      return {
        phoneDigits,
        state: FLEET_RUNTIME_STATES.PAIRED_STALE,
        cleanedLocks: [],
        vaultSnapshotted: false,
        durationMs: Date.now() - startedAt,
        pairingRequired: false,
        error: err instanceof Error ? err.message : 'Reconnect failed',
      };
    } finally {
      this.activeLocks.delete(phoneDigits);
    }
  }
}

export const fleetReconnectService = new FleetReconnectService();
