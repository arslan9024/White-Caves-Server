/**
 * FleetBootOrchestrator.service.ts — Master-First WhatsApp Fleet Auto-Reconnect
 * & Canonical .tar.gz + .sha256 Vault Recovery Orchestrator on server startup.
 * AEG-042 (<350 lines) | AEG-046 (OOP *.service.ts) | AEG-043-P | TURING-HARDWARE-FAILFAST-020
 */

import path from 'node:path';
import { createLogger } from '../../utils/logger.js';
import {
  cleanStaleChromiumLocks,
  maskSimPhone,
  sortFleetSimsMasterFirst,
  type FleetSimSortable,
} from './fleetLockHygieneIo.service.js';
import {
  DEFAULT_STAGGER_DELAY_MS,
  terminateOrphanedChromiumForSession,
} from './sessionRecovery.service.js';
import { fleetBootSemaphore } from './fleetBootSemaphore.service.js';
import { chromiumProcessGuardService } from './hygiene/chromiumProcessGuard.service.js';
import { fleetBootSemaphoreService } from './pool/fleetBootSemaphore.service.js';
import { fleetAutoHealWatchdogService } from './watchdog/fleetAutoHealWatchdog.service.js';
import { runBoundedFleetBootPool } from './fleetBootPool.fp.js';
import { fleetLifecycleTracker } from './lifecycle/fleetLifecycle.js';
import { resolveFleetLifecycleAction } from './lifecycle/fleetLifecycleSwitch.fp.js';
import {
  formatCanonicalSimId,
  isReservedSovereignMasterDigits,
  isReservedUnderReviewDigits,
  parseCanonicalSimIndex,
} from './fleet/fleetCanonicalIndex.fp.js';
import {
  createCanonicalSimSnapshot,
  verifyAndRestoreCanonicalSimSnapshot,
} from './fleet/fleetCanonicalSnapshot.service.js';
import { fleetRolePolicyService } from './fleet/fleetRolePolicy.service.js';
import { fleetTelemetryBroadcaster } from './fleet/fleetTelemetryBroadcaster.service.js';
import { buildSessionRecoveryEvent, isSimUnderReview } from './fleet/fleetTelemetryPayload.fp.js';
import { SOVEREIGN_MASTER_SIM_INDEX } from './fleet/fleetRoles.constants.js';
import { whatsAppFleetPersistenceService } from './WhatsAppFleetPersistenceService.js';

const NON_SIM_CONTROL_IDS = new Set(['linda-broadcast', 'linda-outreach-control']);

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

  private isEntryUnderReview(sim: Pick<FleetBootSimEntry, 'simId' | 'phoneNumber' | 'underReview' | 'status'>): boolean {
    const key = sim.phoneNumber || sim.simId;
    return Boolean(
      sim.underReview ||
        sim.status === 'UNDER_REVIEW' ||
        isReservedUnderReviewDigits(key) ||
        isSimUnderReview(key) ||
        fleetRolePolicyService.isSimUnderReviewSync(key),
    );
  }

  private resolveSimIndex(sim: Pick<FleetBootSimEntry, 'simId' | 'phoneNumber' | 'isPrimaryMaster' | 'role'>): number | null {
    const direct = parseCanonicalSimIndex(sim.simId);
    if (direct !== null) return direct;
    const key = sim.phoneNumber || sim.simId;
    if (
      sim.isPrimaryMaster ||
      sim.role?.toUpperCase() === 'MASTER' ||
      isReservedSovereignMasterDigits(key)
    ) {
      return SOVEREIGN_MASTER_SIM_INDEX;
    }
    return fleetRolePolicyService.getPolicyBySimSync(key)?.simIndex ?? null;
  }

  /**
   * Persists an atomic `.tar.gz` + `.tar.gz.sha256` canonical snapshot whenever a SIM reaches READY.
   */
  public persistSessionSnapshot(simId: string): boolean {
    if (isReservedUnderReviewDigits(simId) || fleetRolePolicyService.isSimUnderReviewSync(simId)) {
      return false;
    }
    const simIndex = this.resolveSimIndex({ simId, phoneNumber: simId });
    if (simIndex === null) {
      return false;
    }
    const snap = createCanonicalSimSnapshot({
      simIndex,
      authRoot: this.deps.authDir,
      backupsRoot: this.deps.backupDir,
      isUnderReview: false,
    });
    if (snap.ok && snap.sha256) {
      void fleetRolePolicyService.updateSnapshotDigest(simIndex, snap.sha256).catch(() => undefined);
      log.info(`[${maskSimPhone(simId)}] Persisted canonical snapshot ${snap.simId}.tar.gz`);
      return true;
    }
    if (!snap.skipped) {
      log.warn(`[${maskSimPhone(simId)}] Canonical snapshot persist skipped: ${snap.reason}`);
    }
    return false;
  }

  private async bootSingleSim(sim: FleetBootSimEntry): Promise<'READY' | 'NEEDS_PAIRING'> {
    const masked = maskSimPhone(sim.phoneNumber || sim.simId);

    if (this.isEntryUnderReview(sim)) {
      log.info(`[${masked}] Skipping UNDER_REVIEW SIM boot & snapshot restore`);
      return 'NEEDS_PAIRING';
    }

    const simIndex = this.resolveSimIndex(sim);
    const lockTargetId = simIndex !== null ? formatCanonicalSimId(simIndex) : sim.simId;

    // Advisory metadata hydration only; disk .wwebjs_auth/.linda-vault remains authoritative
    const hydrated = await whatsAppFleetPersistenceService.hydrateSessionMetadata(lockTargetId);
    if (hydrated?.rateLimitedUntil && hydrated.rateLimitedUntil.getTime() > Date.now()) {
      log.warn(`[${masked}] Advisory persisted rate-limit window active until ${hydrated.rateLimitedUntil.toISOString()}`);
    }

    this.emitProgress(sim, 'CLEANING_LOCKS', 1);
    const sessionDir = path.join(
      this.deps.authDir,
      lockTargetId.startsWith('session-') ? lockTargetId : `session-${lockTargetId}`,
    );
    terminateOrphanedChromiumForSession(sessionDir);
    const lockRes = cleanStaleChromiumLocks(this.deps.authDir, lockTargetId);
    if (lockRes.removed.length > 0) {
      log.info(`[${masked}] Cleaned ${lockRes.removed.length} stale lock(s)`);
    }

    // Single-attempt restore + boot (TURING-HARDWARE-FAILFAST-020: zero retry loops)
    try {
      if (simIndex !== null) {
        this.emitProgress(sim, 'RESTORING_VAULT', 1);
        const vaultRes = verifyAndRestoreCanonicalSimSnapshot({
          simIndex,
          authRoot: this.deps.authDir,
          backupsRoot: this.deps.backupDir,
          isUnderReview: false,
          onRecoveryEvent: (ev) => {
            if (ev.tier === 'FAILED') {
              fleetTelemetryBroadcaster.emitSessionRecovery({
                simId: sim.phoneNumber || ev.simId,
                tier: 'FAILED',
                detail: ev.detail,
              });
              const gen = fleetTelemetryBroadcaster.nextPairingGeneration(ev.simId);
              this.deps.emitSocketEvent?.(
                'whatsapp:session:recovery',
                buildSessionRecoveryEvent({
                  simId: sim.phoneNumber || ev.simId,
                  tier: 'FAILED',
                  pairingGeneration: gen,
                  detail: ev.detail,
                }),
              );
            }
          },
        });

        if (vaultRes.status === 'QUARANTINED') {
          fleetLifecycleTracker.recordStage(sim.simId, '2.VAULT_RESTORE', 'FAIL', vaultRes.reason ?? 'QUARANTINED');
          log.warn(`[${masked}] Snapshot quarantined (${vaultRes.reason}); failing fast to NEEDS_PAIRING`);
          this.emitProgress(sim, 'NEEDS_PAIRING', 1, vaultRes.reason ?? 'SHA256_MISMATCH_QUARANTINED');
          return 'NEEDS_PAIRING';
        }
        fleetLifecycleTracker.recordStage(sim.simId, '2.VAULT_RESTORE', 'OK', vaultRes.restored ? 'Restored' : 'Verified');
        if (vaultRes.restored) {
          log.info(`[${masked}] Restored canonical snapshot ${vaultRes.simId}.tar.gz`);
        }
      }

      this.emitProgress(sim, 'RECONNECTING', 1);
      await chromiumProcessGuardService
        .cleanAndVerifySessionLocks(path.join(this.deps.authDir, lockTargetId))
        .catch(() => undefined);
      fleetLifecycleTracker.recordStage(sim.simId, '3.LOCK_HYGIENE', 'OK', 'Locks cleaned');
      const launchRes = await fleetBootSemaphore.acquireAndLaunch(sim.simId, () =>
        this.deps.connectSim(sim),
      );
      if (launchRes.circuitBroken) {
        fleetLifecycleTracker.recordStage(sim.simId, '5.AUTH_OR_PAIR', 'FAIL', 'Auth expired — circuit broken');
        this.emitProgress(sim, 'NEEDS_PAIRING', 1, 'Auth expired — circuit broken');
        return 'NEEDS_PAIRING';
      }
      if (!launchRes.ok) {
        const errMsg = launchRes.error ?? 'Semaphore boot launch failed';
        fleetLifecycleTracker.recordStage(sim.simId, '4.ENGINE_LAUNCH', 'FAIL', errMsg.slice(0, 120));
        const decision = resolveFleetLifecycleAction('4.ENGINE_LAUNCH', 'FAIL');
        if (decision.data?.shouldRetry) {
          await defaultSleep(1500);
          const retryRes = await fleetBootSemaphore.acquireAndLaunch(sim.simId, () =>
            this.deps.connectSim(sim),
          );
          if (retryRes.ok && retryRes.value === 'READY') {
            fleetLifecycleTracker.recordStage(sim.simId, '5.AUTH_OR_PAIR', 'OK', 'Session READY after transient retry');
            this.emitProgress(sim, 'READY', 1);
            return 'READY';
          }
        }
        this.emitProgress(sim, 'NEEDS_PAIRING', 1, errMsg.slice(0, 120));
        return 'NEEDS_PAIRING';
      }
      fleetLifecycleTracker.recordStage(sim.simId, '4.ENGINE_LAUNCH', 'OK', 'Engine launched');
      if (launchRes.value === 'READY') {
        fleetLifecycleTracker.recordStage(sim.simId, '5.AUTH_OR_PAIR', 'OK', 'Session READY');
        const snapshotId = simIndex !== null ? formatCanonicalSimId(simIndex) : sim.simId;
        this.persistSessionSnapshot(snapshotId);
        void whatsAppFleetPersistenceService
          .recordLifecycleEvent({
            sessionId: snapshotId,
            simId: lockTargetId,
            eventType: 'READY',
            state: 'READY',
            authDirPath: this.deps.authDir,
          })
          .catch(() => undefined);
        this.emitProgress(sim, 'READY', 1);
        return 'READY';
      }
      this.emitProgress(sim, 'NEEDS_PAIRING', 1, 'Session requires pairing');
      return 'NEEDS_PAIRING';
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      log.warn(`[${masked}] Single-attempt boot failed: ${msg}`);
      this.emitProgress(sim, 'NEEDS_PAIRING', 1, `Fail-fast (${masked}): ${msg.slice(0, 120)}`);
      return 'NEEDS_PAIRING';
    }
  }

  /**
   * Automatically boots all active non-UNDER_REVIEW fleet SIMs on server startup:
   * Primary Master SIM first, then staggered sequential queue.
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
    void whatsAppFleetPersistenceService.pruneOldEventLogs().catch(() => undefined);
    await whatsAppFleetPersistenceService.listPersistedSessions().catch(() => []);
    const sleep = this.deps.sleep ?? defaultSleep;
    const staggerMs = this.deps.staggerDelayMs ?? fleetBootSemaphoreService.getDynamicStaggerMs();
    let ready = 0;
    let needsPairing = 0;
    const bootResults = new Map<string, 'READY' | 'NEEDS_PAIRING'>();

    try {
      const activeSims = (await this.deps.listActiveSims()).filter(
        (s) =>
          s.isActive !== false &&
          !this.isEntryUnderReview(s) &&
          !NON_SIM_CONTROL_IDS.has(s.simId.trim().toLowerCase()),
      );
      const ordered = sortFleetSimsMasterFirst(activeSims);
      log.info(`Starting Master-First bounded-pool fleet boot for ${ordered.length} SIM(s)`);

      const recordBoot = async (sim: FleetBootSimEntry) => {
        const result = await this.bootSingleSim(sim);
        bootResults.set(sim.simId, result);
        if (result === 'READY') ready++;
        else needsPairing++;
      };

      // 1. Boot Master SIM first before opening secondary worker pool
      if (ordered.length > 0) {
        await recordBoot(ordered[0]);
      }

      // 2. Boot remaining SIMs with bounded concurrency (2 workers) + staggered launch
      await runBoundedFleetBootPool(ordered.slice(1), 2, staggerMs, sleep, recordBoot);

      return { total: ordered.length, ready, needsPairing };
    } finally {
      this.isBooting = false;
      if ((this.deps as { enableWatchdog?: boolean }).enableWatchdog) {
        fleetAutoHealWatchdogService.armAfterBoot({
          getSims: async () =>
            (await this.deps.listActiveSims()).map((s) => ({
              simId: s.simId,
              status: bootResults.get(s.simId) === 'READY' ? 'READY' : 'DISCONNECTED',
              attemptCount: 0,
              lastAttemptAtMs: 0,
              isPaused: false,
            })),
          reconnectSim: async (simId: string) => {
            await this.deps.connectSim({ simId, phoneNumber: simId });
          },
          pauseSession: async (simId: string) => {
            this.deps.emitSocketEvent?.('whatsapp:fleet:fallback-pairing', {
              simId,
              autoOpenDrawer: true,
            });
          },
          isLocked: () => false,
        });
      }
    }
  }
}
