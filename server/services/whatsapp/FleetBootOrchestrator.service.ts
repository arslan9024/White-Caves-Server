/**
 * FleetBootOrchestrator.service.ts — Master-First WhatsApp Fleet Auto-Reconnect
 * & Vault Recovery Orchestrator on server startup (:5000).
 * AEG-042 (<350 lines) | AEG-046 (OOP *.service.ts) | AEG-043-P (masked SIM IDs)
 */

import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from '../../utils/logger.js';
import {
  cleanStaleChromiumLocks,
  maskSimPhone,
  resolveSimSessionDir,
  sortFleetSimsMasterFirst,
  type FleetSimSortable,
} from './fleetLockHygiene.fp.js';
import {
  DEFAULT_STAGGER_DELAY_MS,
  verifyAndRestoreSessionVault,
} from './sessionRecovery.fp.js';
import { writeSnapshotSha256Atomic } from './sessionVaultIntegrity.fp.js';
import { fleetBootSemaphore } from './fleetBootSemaphore.service.js';

const log = createLogger('FleetBootOrchestrator');

export type FleetBootStage =
  | 'CLEANING_LOCKS'
  | 'RESTORING_VAULT'
  | 'RECONNECTING'
  | 'READY'
  | 'NEEDS_PAIRING';

export interface FleetBootSimEntry extends FleetSimSortable {
  simId: string;
  phoneNumber: string;
  isActive?: boolean;
  underReview?: boolean;
  status?: string;
}

export interface FleetBootProgressEvent {
  simId: string;
  maskedSimId: string;
  stage: FleetBootStage;
  isPrimaryMaster: boolean;
  attempt: number;
  detail?: string;
  timestamp: string;
}

export interface FleetBootDependencies {
  authDir: string;
  backupDir: string;
  staggerDelayMs?: number;
  maxRetries?: number;
  listActiveSims: () => Promise<FleetBootSimEntry[]>;
  connectSim: (sim: FleetBootSimEntry) => Promise<'READY' | 'NEEDS_PAIRING'>;
  emitSocketEvent?: (event: string, payload: unknown) => void;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export class FleetBootOrchestratorService {
  private readonly deps: FleetBootDependencies;
  private isBooting = false;

  constructor(deps: FleetBootDependencies) {
    this.deps = deps;
  }

  private emitProgress(
    sim: FleetBootSimEntry,
    stage: FleetBootStage,
    attempt: number,
    detail?: string,
  ): void {
    const maskedSimId = maskSimPhone(sim.phoneNumber || sim.simId);
    const payload: FleetBootProgressEvent = {
      simId: maskedSimId,
      maskedSimId,
      stage,
      isPrimaryMaster: Boolean(sim.isPrimaryMaster || sim.role === 'MASTER'),
      attempt,
      detail,
      timestamp: new Date().toISOString(),
    };
    this.deps.emitSocketEvent?.('whatsapp:fleet:boot-progress', payload);
    this.deps.emitSocketEvent?.('whatsapp:fleet:status', {
      simId: maskedSimId,
      status: stage,
      timestamp: payload.timestamp,
    });
  }

  /**
   * Persists a fresh rotated snapshot to `.wwebjs_auth_backups/<simId>/`
   * with `snapshot.sha256.json` whenever a SIM reaches READY or authenticated.
   */
  public persistSessionSnapshot(simId: string): boolean {
    const safeId = simId.replace(/[^a-zA-Z0-9_-]/g, '');
    const liveDir = resolveSimSessionDir(this.deps.authDir, safeId);
    const targetBackupDir = path.join(this.deps.backupDir, safeId);
    if (!fs.existsSync(liveDir)) {
      return false;
    }
    try {
      fs.mkdirSync(targetBackupDir, { recursive: true });
      fs.cpSync(liveDir, targetBackupDir, { recursive: true, force: true });
      writeSnapshotSha256Atomic(targetBackupDir, safeId);
      log.info(`[${maskSimPhone(simId)}] Persisted rotated vault snapshot`);
      return true;
    } catch (err) {
      log.warn(
        `[${maskSimPhone(simId)}] Snapshot persist failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }

  private async bootSingleSim(sim: FleetBootSimEntry): Promise<'READY' | 'NEEDS_PAIRING'> {
    const masked = maskSimPhone(sim.phoneNumber || sim.simId);
    const maxRetries = this.deps.maxRetries ?? 2;

    this.emitProgress(sim, 'CLEANING_LOCKS', 1);
    const lockRes = cleanStaleChromiumLocks(this.deps.authDir, sim.simId);
    if (lockRes.removed.length > 0) {
      log.info(`[${masked}] Cleaned ${lockRes.removed.length} stale lock(s)`);
    }

    this.emitProgress(sim, 'RESTORING_VAULT', 1);
    const vaultRes = verifyAndRestoreSessionVault(
      this.deps.authDir,
      this.deps.backupDir,
      sim.simId,
    );
    if (vaultRes.restored) {
      log.info(`[${masked}] Restored session from vault (${vaultRes.reason})`);
    }

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      this.emitProgress(sim, 'RECONNECTING', attempt);
      try {
        const launchRes = await fleetBootSemaphore.acquireAndLaunch(sim.simId, () =>
          this.deps.connectSim(sim),
        );
        if (launchRes.circuitBroken) {
          this.emitProgress(sim, 'NEEDS_PAIRING', attempt, 'Auth expired — circuit broken');
          return 'NEEDS_PAIRING';
        }
        if (!launchRes.ok) {
          throw new Error(launchRes.error ?? 'Semaphore boot launch failed');
        }
        const outcome = launchRes.value;
        if (outcome === 'READY') {
          this.persistSessionSnapshot(sim.simId);
          this.emitProgress(sim, 'READY', attempt);
          return 'READY';
        }
        this.emitProgress(sim, 'NEEDS_PAIRING', attempt, 'Session requires pairing');
        return 'NEEDS_PAIRING';
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const isFailFast = /LOGGED_OUT|429|TOO_MANY_ATTEMPTS|Too many attempts|RATE_LIMIT/i.test(msg);
        log.warn(`[${masked}] Boot attempt ${attempt}/${maxRetries} error: ${msg}`);
        if (isFailFast) {
          this.emitProgress(sim, 'NEEDS_PAIRING', attempt, `Fail-fast (${masked}): ${msg.slice(0, 120)}`);
          return 'NEEDS_PAIRING';
        }
        if (attempt < maxRetries) {
          cleanStaleChromiumLocks(this.deps.authDir, sim.simId);
          await (this.deps.sleep ?? defaultSleep)(2_000 * attempt);
        }
      }
    }

    this.emitProgress(sim, 'NEEDS_PAIRING', maxRetries, 'Exhausted auto-reconnect retries');
    return 'NEEDS_PAIRING';
  }

  /**
   * Automatically boots all active fleet SIMs on server startup:
   * Primary Master SIM first, then staggered sequential queue (10-15s spacing).
   */
  public async bootAllFleetSimsOnStartup(): Promise<{
    total: number;
    ready: number;
    needsPairing: number;
  }> {
    if (this.isBooting) {
      log.warn('Fleet boot already in progress — skipping duplicate trigger');
      return { total: 0, ready: 0, needsPairing: 0 };
    }

    this.isBooting = true;
    fleetBootSemaphore.registerShutdownHooks();
    const sleep = this.deps.sleep ?? defaultSleep;
    const staggerMs = this.deps.staggerDelayMs ?? DEFAULT_STAGGER_DELAY_MS;
    let ready = 0;
    let needsPairing = 0;

    try {
      const activeSims = (await this.deps.listActiveSims()).filter(
        (s) => s.isActive !== false && !s.underReview && s.status !== 'UNDER_REVIEW',
      );
      const ordered = sortFleetSimsMasterFirst(activeSims);
      log.info(`Starting Master-First fleet auto-reconnect for ${ordered.length} SIM(s)`);

      for (let i = 0; i < ordered.length; i++) {
        const sim = ordered[i];
        const result = await this.bootSingleSim(sim);
        if (result === 'READY') {
          ready++;
        } else {
          needsPairing++;
        }
        if (i < ordered.length - 1 && staggerMs > 0) {
          await sleep(staggerMs);
        }
      }

      return { total: ordered.length, ready, needsPairing };
    } finally {
      this.isBooting = false;
    }
  }
}
