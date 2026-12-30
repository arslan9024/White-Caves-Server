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
} from './fleetLockHygieneIo.service.js';
import { terminateOrphanedChromiumForSession } from './sessionRecovery.service.js';
import { fleetBootSemaphore } from './fleetBootSemaphore.service.js';
import { chromiumProcessGuardService } from './hygiene/chromiumProcessGuard.service.js';
import { fleetBootSemaphoreService } from './pool/fleetBootSemaphore.service.js';
import { fleetAutoHealWatchdogService } from './watchdog/fleetAutoHealWatchdog.service.js';
import { runBoundedFleetBootPool } from './fleetBootPool.fp.js';
import { fleetLifecycleTracker } from './lifecycle/fleetLifecycle.js';
import { resolveFleetLifecycleAction } from './lifecycle/fleetLifecycleSwitch.fp.js';
import {
  formatPhoneSessionId,
  isReservedUnderReviewDigits,
  isValidPhoneDigits,
  normalizePhoneDigits,
} from './fleet/fleetCanonicalIndex.fp.js';
import {
  createCanonicalSimSnapshot,
  verifyAndRestoreCanonicalSimSnapshot,
} from './fleet/fleetCanonicalSnapshot.service.js';
import { fleetRolePolicyService } from './fleet/fleetRolePolicy.service.js';
import { evaluateSimWakeRotation } from './fleet/simWakeRotation.fp.js';
import { fleetTelemetryBroadcaster } from './fleet/fleetTelemetryBroadcaster.service.js';
import { buildSessionRecoveryEvent } from './fleet/fleetTelemetryPayload.fp.js';
import { whatsAppFleetPersistenceService } from './WhatsAppFleetPersistenceService.js';
import {
  buildBootProgressEvent,
  isBootEntryUnderReview,
  NON_SIM_CONTROL_IDS,
  resolveBootPhoneDigits,
} from './fleetBootOrchestrator.fp.js';
import type {
  FleetBootDependencies,
  FleetBootProgressEvent,
  FleetBootSimEntry,
  FleetBootStage,
} from './fleetBootOrchestrator.types.js';

export type {
  FleetBootDependencies,
  FleetBootProgressEvent,
  FleetBootSimEntry,
  FleetBootStage,
};

const log = createLogger('FleetBootOrchestrator');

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
    const payload = buildBootProgressEvent(sim, stage, attempt, detail, new Date().toISOString());
    this.deps.emitSocketEvent?.('whatsapp:fleet:boot-progress', payload);
    this.deps.emitSocketEvent?.('whatsapp:fleet:status', {
      phoneDigits: payload.phoneDigits,
      maskedPhone: payload.maskedPhone,
      status: stage,
      timestamp: payload.timestamp,
    });
  }

  /**
   * Persists an atomic `.tar.gz` + `.tar.gz.sha256` canonical snapshot whenever a line reaches READY.
   */
  public persistSessionSnapshot(phoneDigitsOrRaw: string): boolean {
    const phoneDigits = normalizePhoneDigits(phoneDigitsOrRaw);
    if (!phoneDigits || !isValidPhoneDigits(phoneDigits)) {
      return false;
    }
    if (
      isReservedUnderReviewDigits(phoneDigits) ||
      fleetRolePolicyService.isSimUnderReviewSync(phoneDigits)
    ) {
      return false;
    }
    const snap = createCanonicalSimSnapshot({
      phoneDigits,
      authRoot: this.deps.authDir,
      backupsRoot: this.deps.backupDir,
      isUnderReview: false,
    });
    if (snap.ok && snap.sha256) {
      void fleetRolePolicyService.updateSnapshotDigest(phoneDigits, snap.sha256).catch(() => undefined);
      log.info(`[${maskSimPhone(phoneDigits)}] Persisted canonical snapshot ${snap.phoneDigits}.tar.gz`);
      return true;
    }
    if (!snap.skipped) {
      log.warn(`[${maskSimPhone(phoneDigits)}] Canonical snapshot persist skipped: ${snap.reason}`);
    }
    return false;
  }

  private async bootSingleSim(sim: FleetBootSimEntry): Promise<'READY' | 'NEEDS_PAIRING'> {
    const masked = maskSimPhone(sim.phoneNumber || sim.phoneDigits);

    if (isBootEntryUnderReview(sim, (k) => fleetRolePolicyService.isSimUnderReviewSync(k))) {
      log.info(`[${masked}] Skipping UNDER_REVIEW line boot & snapshot restore`);
      return 'NEEDS_PAIRING';
    }

    const phoneDigitsForRotation = resolveBootPhoneDigits(sim) ?? sim.phoneDigits;
    const wakeDecision = evaluateSimWakeRotation({
      phoneDigits: phoneDigitsForRotation,
      isMaster: Boolean((sim as { isMaster?: boolean }).isMaster),
      hasQueuedOutbound: false,
      isDispatching: false,
      lastSyncAtMs: (sim as { lastSyncAtMs?: number | null }).lastSyncAtMs ?? null,
      syncStartedAtMs: null,
      nowMs: Date.now(),
    });
    if (!wakeDecision.shouldBeAwake) {
      log.info(`[${masked}] Skipping boot per wake-rotation policy: ${wakeDecision.reason}`);
      return 'NEEDS_PAIRING';
    }

    const phoneDigits = resolveBootPhoneDigits(sim);
    const lockTargetId = phoneDigits ?? sim.phoneDigits;
    const sessionId = phoneDigits ? formatPhoneSessionId(phoneDigits) : `session-${lockTargetId}`;

    // Advisory metadata hydration only; disk .wwebjs_auth/.linda-vault remains authoritative
    const hydrated = await whatsAppFleetPersistenceService.hydrateSessionMetadata(sessionId);
    if (hydrated?.rateLimitedUntil && hydrated.rateLimitedUntil.getTime() > Date.now()) {
      log.warn(`[${masked}] Advisory persisted rate-limit window active until ${hydrated.rateLimitedUntil.toISOString()}`);
    }

    this.emitProgress(sim, 'CLEANING_LOCKS', 1);
    const sessionDir = path.join(this.deps.authDir, sessionId);
    terminateOrphanedChromiumForSession(sessionDir);
    const lockRes = cleanStaleChromiumLocks(this.deps.authDir, lockTargetId);
    if (lockRes.removed.length > 0) {
      log.info(`[${masked}] Cleaned ${lockRes.removed.length} stale lock(s)`);
    }

    // Single-attempt restore + boot (TURING-HARDWARE-FAILFAST-020: zero retry loops)
    try {
      if (phoneDigits && isValidPhoneDigits(phoneDigits)) {
        this.emitProgress(sim, 'RESTORING_VAULT', 1);
        const vaultRes = verifyAndRestoreCanonicalSimSnapshot({
          phoneDigits,
          authRoot: this.deps.authDir,
          backupsRoot: this.deps.backupDir,
          isUnderReview: false,
          onRecoveryEvent: (ev) => {
            if (ev.tier === 'FAILED') {
              fleetTelemetryBroadcaster.emitSessionRecovery({
                phoneDigits,
                tier: 'FAILED',
                detail: ev.detail,
              });
              const gen = fleetTelemetryBroadcaster.nextPairingGeneration(ev.phoneDigits);
              this.deps.emitSocketEvent?.(
                'whatsapp:session:recovery',
                buildSessionRecoveryEvent({
                  phoneDigits,
                  tier: 'FAILED',
                  pairingGeneration: gen,
                  detail: ev.detail,
                }),
              );
            }
          },
        });

        if (vaultRes.status === 'QUARANTINED') {
          fleetLifecycleTracker.recordStage(lockTargetId, '2.VAULT_RESTORE', 'FAIL', vaultRes.reason ?? 'QUARANTINED');
          log.warn(`[${masked}] Snapshot quarantined (${vaultRes.reason}); failing fast to NEEDS_PAIRING`);
          this.emitProgress(sim, 'NEEDS_PAIRING', 1, vaultRes.reason ?? 'SHA256_MISMATCH_QUARANTINED');
          return 'NEEDS_PAIRING';
        }
        fleetLifecycleTracker.recordStage(lockTargetId, '2.VAULT_RESTORE', 'OK', vaultRes.restored ? 'Restored' : 'Verified');
        if (vaultRes.restored) {
          log.info(`[${masked}] Restored canonical snapshot ${vaultRes.phoneDigits}.tar.gz`);
        }
      }

      this.emitProgress(sim, 'RECONNECTING', 1);
      await chromiumProcessGuardService.cleanAndVerifySessionLocks(sessionDir).catch(() => undefined);
      fleetLifecycleTracker.recordStage(lockTargetId, '3.LOCK_HYGIENE', 'OK', 'Locks cleaned');
      const launchRes = await fleetBootSemaphore.acquireAndLaunch(lockTargetId, () =>
        this.deps.connectSim(sim),
      );
      if (launchRes.circuitBroken) {
        fleetLifecycleTracker.recordStage(lockTargetId, '5.AUTH_OR_PAIR', 'FAIL', 'Auth expired — circuit broken');
        this.emitProgress(sim, 'NEEDS_PAIRING', 1, 'Auth expired — circuit broken');
        return 'NEEDS_PAIRING';
      }
      if (!launchRes.ok) {
        const errMsg = launchRes.error ?? 'Semaphore boot launch failed';
        fleetLifecycleTracker.recordStage(lockTargetId, '4.ENGINE_LAUNCH', 'FAIL', errMsg.slice(0, 120));
        const decision = resolveFleetLifecycleAction('4.ENGINE_LAUNCH', 'FAIL');
        if (decision.data?.shouldRetry) {
          await defaultSleep(1500);
          const retryRes = await fleetBootSemaphore.acquireAndLaunch(lockTargetId, () =>
            this.deps.connectSim(sim),
          );
          if (retryRes.ok && retryRes.value === 'READY') {
            fleetLifecycleTracker.recordStage(lockTargetId, '5.AUTH_OR_PAIR', 'OK', 'Session READY after transient retry');
            this.emitProgress(sim, 'READY', 1);
            return 'READY';
          }
        }
        this.emitProgress(sim, 'NEEDS_PAIRING', 1, errMsg.slice(0, 120));
        return 'NEEDS_PAIRING';
      }

      fleetLifecycleTracker.recordStage(lockTargetId, '4.ENGINE_LAUNCH', 'OK', 'Engine launched');
      if (launchRes.value === 'READY') {
        fleetLifecycleTracker.recordStage(lockTargetId, '5.AUTH_OR_PAIR', 'OK', 'Session READY');
        if (phoneDigits) this.persistSessionSnapshot(phoneDigits);
        void whatsAppFleetPersistenceService
          .recordLifecycleEvent({
            sessionId,
            phoneDigits: lockTargetId,
            eventType: 'READY',
            state: 'READY',
            authDirPath: this.deps.authDir,
          } as unknown as Parameters<typeof whatsAppFleetPersistenceService.recordLifecycleEvent>[0])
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
   * Automatically boots all active non-UNDER_REVIEW fleet lines on server startup:
   * Primary Master line first, then bounded worker pool.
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
          !isBootEntryUnderReview(s, (k) => fleetRolePolicyService.isSimUnderReviewSync(k)) &&
          !NON_SIM_CONTROL_IDS.has(s.phoneDigits.trim().toLowerCase()),
      );
      const ordered = sortFleetSimsMasterFirst(activeSims);
      log.info(`Starting Master-First bounded-pool fleet boot for ${ordered.length} line(s)`);

      const recordBoot = async (sim: FleetBootSimEntry) => {
        const result = await this.bootSingleSim(sim);
        bootResults.set(sim.phoneDigits, result);
        if (result === 'READY') ready++;
        else needsPairing++;
      };

      if (ordered.length > 0) {
        await recordBoot(ordered[0]);
      }
      // Strict sequential boot (concurrency = 1) prevents simultaneous Chromium launches from contending for CPU/RAM.
      await runBoundedFleetBootPool(ordered.slice(1), 1, staggerMs, sleep, recordBoot);

      return { total: ordered.length, ready, needsPairing };
    } finally {
      this.isBooting = false;
      if (this.deps.enableWatchdog) {
        fleetAutoHealWatchdogService.armAfterBoot({
          getSims: async () =>
            (await this.deps.listActiveSims()).map((s) => ({
              phoneDigits: s.phoneDigits,
              status: bootResults.get(s.phoneDigits) === 'READY' ? 'READY' : 'DISCONNECTED',
              attemptCount: 0,
              lastAttemptAtMs: 0,
              isPaused: false,
            })),
          reconnectSim: async (phoneDigits: string) => {
            await this.deps.connectSim({ phoneDigits, phoneNumber: phoneDigits });
          },
          pauseSession: async (phoneDigits: string) => {
            this.deps.emitSocketEvent?.('whatsapp:fleet:fallback-pairing', {
              phoneDigits,
              autoOpenDrawer: true,
            });
          },
          isLocked: () => false,
        } as unknown as Parameters<typeof fleetAutoHealWatchdogService.armAfterBoot>[0]);
      }
    }
  }
}
