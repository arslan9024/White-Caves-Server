/**
 * FleetAutoHealWatchdog.ts — OOP background watchdog for Master-first WhatsApp
 * self-healing, rotating known-good session snapshots (retaining latest 3),
 * and immediate Master SIM recovery.
 * AEG-042 (<350 lines) | AEG-046 (OOP service) | AEG-043-P (masked IDs)
 */

import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from '../../utils/logger.js';
import { fleetStateBroadcaster } from './fleetStateBroadcaster.service.js';
import { isMasterSimEntry, purgeStaleChromiumLocks, shouldAutoHealSim, sortFleetSimsMasterFirst, validateSessionDirIntegrity } from './sessionRecovery.service.js';
import { selectValidSnapshotWithRollback } from './snapshotChecksum.service.js';
import { maskPhoneLast4 } from './fleet/fleetTelemetryPayload.fp.js';
import { getSocketServer } from '../socketServer.js';
import { evaluateHeartbeatEscalation, MAX_HEARTBEAT_CONCURRENCY, probeFleetHeartbeatsBounded } from './sessionHeartbeat.fp.js';
import { whatsAppFleetPersistenceService } from './WhatsAppFleetPersistenceService.js';
import { buildHeartbeatProbes, buildVaultRollbackEvent, createOrResetAttemptState, evaluateEntryShiftWindow, resolveWatchdogSessionDir, sanitizeVaultKey } from './fleetAutoHealWatchdog.fp.js';
import { writeAndPruneRotatingSnapshot } from './fleetAutoHealWatchdog.io.service.js';
import { evaluateSimHibernation } from './lifecycle/simHibernationPolicy.fp.js';
import { evaluateSimWakeRotation } from './fleet/simWakeRotation.fp.js';
import type { WatchdogSimEntry, VaultRollbackEvent, WatchdogDeps, SimAttemptState, RecoverMasterResult } from './FleetAutoHealWatchdog.types.js';
import { MAX_RETAINED_SNAPSHOTS, PROBE_TIMEOUT_MS } from './FleetAutoHealWatchdog.constants.js';

const log = createLogger('FleetAutoHealWatchdog');

export type { WatchdogSimEntry, VaultRollbackEvent, WatchdogDeps, RecoverMasterResult };

export class FleetAutoHealWatchdog {
  private readonly state = new Map<string, SimAttemptState>();
  private readonly consecutiveProbeFailures = new Map<string, number>();
  private readonly pausedSessions = new Set<string>();
  private isProbing = false;
  private timer: NodeJS.Timeout | null = null;
  private isTicking = false;

  constructor(private readonly deps: WatchdogDeps) {}

  public pauseSession(sessionId: string): void {
    this.pausedSessions.add(sessionId);
  }

  public resumeSession(sessionId: string): void {
    this.pausedSessions.delete(sessionId);
  }

  public isSessionPaused(sessionId: string): boolean {
    return this.pausedSessions.has(sessionId);
  }

  public async probeFleetWithMutex(): Promise<void> {
    if (this.isProbing || !this.deps.probeSimHeartbeat) return;
    this.isProbing = true;
    try {
      const entries = this.deps
        .getFleetEntries()
        .filter((e) => !this.pausedSessions.has(e.phoneDigits));
      const probes = buildHeartbeatProbes(entries, this.deps.probeSimHeartbeat);
      const results = await probeFleetHeartbeatsBounded(
        probes,
        MAX_HEARTBEAT_CONCURRENCY,
        PROBE_TIMEOUT_MS,
      );
      for (let i = 0; i < entries.length; i++) {
        const phoneDigits = entries[i].phoneDigits;
        const failed = !results[i]?.ok;
        const prev = this.consecutiveProbeFailures.get(phoneDigits) ?? 0;
        const decision = evaluateHeartbeatEscalation(prev, failed);
        this.consecutiveProbeFailures.set(phoneDigits, decision.consecutiveTimeouts);
        if (decision.shouldEscalate) {
          this.deps.onSimStaleHeartbeat?.(phoneDigits);
        }
      }
    } finally {
      this.isProbing = false;
    }
  }

  start(intervalMs = 30_000): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private getOrInitState(phoneDigits: string, nowMs: number): SimAttemptState {
    const existing = this.state.get(phoneDigits);
    const next = createOrResetAttemptState(existing, nowMs);
    if (!existing) {
      this.state.set(phoneDigits, next);
    }
    return next;
  }

  async tick(nowMs = Date.now()): Promise<void> {
    if (this.isTicking) return;
    this.isTicking = true;
    try {
      await this.tickInternal(nowMs);
    } finally {
      this.isTicking = false;
    }
  }

  private async tickInternal(nowMs = Date.now()): Promise<void> {
    const entries = sortFleetSimsMasterFirst(this.deps.getFleetEntries());
    for (const entry of entries) {
      const st = this.getOrInitState(entry.phoneDigits, nowMs);
      const prevStatus = st.lastStatus;
      st.lastStatus = entry.status;

      if (entry.status === 'READY') {
        if (!isMasterSimEntry(entry) && this.deps.teardownOffShiftSim) {
          const shift = evaluateEntryShiftWindow(entry, entries, nowMs);
          if (!shift.allowed) {
            this.deps.onLog?.(
              `[FleetAutoHealWatchdog] Off-shift teardown for ${maskPhoneLast4(entry.phoneDigits)} (${shift.reason})`,
            );
            await this.deps.teardownOffShiftSim(entry.phoneDigits).catch(() => undefined);
            continue;
          }
        }
        if (!isMasterSimEntry(entry) && this.deps.hibernateIdleSim) {
          const rotation = evaluateSimWakeRotation({
            phoneDigits: entry.phoneDigits,
            isMaster: false,
            hasQueuedOutbound: Boolean((entry as { hasQueuedOutbound?: boolean }).hasQueuedOutbound),
            isDispatching: Boolean((entry as { isDispatching?: boolean }).isDispatching),
            lastSyncAtMs: entry.lastActivityAtMs ?? null,
            syncStartedAtMs: null,
            nowMs,
          });
          if (!rotation.shouldBeAwake) {
            this.deps.onLog?.(
              `[FleetAutoHealWatchdog] Wake-rotation sleep for ${maskPhoneLast4(entry.phoneDigits)} (${rotation.reason})`,
            );
            await this.deps.hibernateIdleSim(entry.phoneDigits, 0).catch(() => undefined);
            continue;
          }
        }
        if (!isMasterSimEntry(entry) && this.deps.hibernateIdleSim && entry.lastActivityAtMs !== undefined) {
          const hib = evaluateSimHibernation({ isMaster: false, status: entry.status, lastActivityAtMs: entry.lastActivityAtMs, nowMs });
          if (hib.hibernate) {
            this.deps.onLog?.(`[FleetAutoHealWatchdog] Hibernating idle SIM ${maskPhoneLast4(entry.phoneDigits)} (idle ${Math.round(hib.idleMs / 1000)}s)`);
            await this.deps.hibernateIdleSim(entry.phoneDigits, hib.idleMs).catch(() => undefined);
            continue;
          }
        }
        if (this.deps.probeSimHeartbeat) {
          const alive = await this.deps.probeSimHeartbeat(entry.phoneDigits).catch(() => false);
          if (!alive) {
            st.consecutiveProbeFailures = (st.consecutiveProbeFailures ?? 0) + 1;
            if (st.consecutiveProbeFailures < 3) {
              this.deps.onLog?.(
                `[FleetAutoHealWatchdog] Heartbeat probe miss ${st.consecutiveProbeFailures}/3 for ${maskPhoneLast4(entry.phoneDigits)} (holding READY)`,
              );
              continue;
            }
            st.lastStatus = 'STALE_HEARTBEAT';
            this.deps.onSimStaleHeartbeat?.(entry.phoneDigits);
            void whatsAppFleetPersistenceService.recordLifecycleEvent({
              sessionId: `session-${sanitizeVaultKey(entry.phoneDigits)}`,
              phoneDigits: entry.phoneDigits,
              eventType: 'DISCONNECT',
              state: 'DISCONNECTED',
              reason: 'stale_heartbeat',
            });
            this.deps.onLog?.(
              `[FleetAutoHealWatchdog] Heartbeat probe failed for ${maskPhoneLast4(entry.phoneDigits)} -> STALE_HEARTBEAT`,
            );
            const decision = shouldAutoHealSim(
              {
                phoneDigits: entry.phoneDigits,
                status: 'STALE_HEARTBEAT',
                underReview: entry.underReview,
                lastAttemptMs: st.lastAttemptMs,
                attemptCount: st.attemptCount,
                dailyPairingCount: st.dailyPairingCount,
              },
              nowMs,
            );
            if (decision.shouldHeal) {
              await this.triggerBackupFirstReconnect(entry.phoneDigits, st, nowMs);
            }
            continue;
          }
        }
        st.attemptCount = 0;
        st.consecutiveProbeFailures = 0;
        void whatsAppFleetPersistenceService.recordHeartbeat({
          sessionId: `session-${sanitizeVaultKey(entry.phoneDigits)}`,
          phoneDigits: entry.phoneDigits,
          state: 'READY',
          nowMs,
        });
        this.saveRotatingSnapshot(entry.phoneDigits, nowMs, st);
        continue;
      }

      const isMaster = isMasterSimEntry(entry);
      const droppedFromReady =
        prevStatus === 'READY' &&
        (entry.status === 'DISCONNECTED' || entry.status === 'STALE_HEARTBEAT');

      if (!isMaster && !droppedFromReady) {
        continue;
      }

      if (!isMaster && !evaluateEntryShiftWindow(entry, entries, nowMs).allowed) {
        continue;
      }

      const decision = shouldAutoHealSim(
        {
          phoneDigits: entry.phoneDigits,
          status: entry.status,
          underReview: entry.underReview,
          lastAttemptMs: st.lastAttemptMs,
          attemptCount: st.attemptCount,
          dailyPairingCount: st.dailyPairingCount,
        },
        nowMs,
      );

      if (!decision.shouldHeal) {
        continue;
      }

      await this.triggerBackupFirstReconnect(entry.phoneDigits, st, nowMs);
    }
  }

  private async triggerBackupFirstReconnect(
    phoneDigits: string,
    st: SimAttemptState,
    nowMs: number,
  ): Promise<{ status: string; pairingCode?: string | null }> {
    const sessionDir = resolveWatchdogSessionDir(this.deps.sessionsRoot, phoneDigits);
    purgeStaleChromiumLocks(sessionDir);

    const { selected: backup, rolledBackFrom } = selectValidSnapshotWithRollback(
      this.deps.backupsRoot,
      phoneDigits,
    );
    if (rolledBackFrom.length > 0) {
      const rollbackEvent = buildVaultRollbackEvent(
        phoneDigits,
        rolledBackFrom,
        backup?.name ?? null,
        nowMs,
      );
      this.deps.onVaultRollback?.(rollbackEvent);
      try {
        const sock = getSocketServer() as unknown as {
          emit?: (ev: string, data: unknown) => void;
        } | null;
        sock?.emit?.('whatsapp:vault:rollback', rollbackEvent);
      } catch (err) {
        log.warn('Failed to emit whatsapp:vault:rollback socket event', {
          err,
          phoneDigits: maskPhoneLast4(phoneDigits),
        });
      }
      this.deps.onLog?.(
        `[FleetAutoHealWatchdog] Vault rollback for ${maskPhoneLast4(phoneDigits)}: skipped [${rolledBackFrom.join(', ')}], restored=${backup?.name ?? 'none'}`,
      );
    }

    if (backup && !validateSessionDirIntegrity(sessionDir).valid) {
      fs.mkdirSync(sessionDir, { recursive: true });
      fs.cpSync(backup.fullPath, sessionDir, { recursive: true, force: true });
    }

    st.lastAttemptMs = nowMs;
    st.attemptCount += 1;

    const result = await this.deps.reconnectSim(phoneDigits, Boolean(backup));
    if (result.status === 'NEEDS_PAIRING') {
      st.dailyPairingCount += 1;
      try {
        fleetStateBroadcaster.broadcastSnapshot('watchdog_needs_pairing');
      } catch (err) {
        log.warn('Failed to broadcast watchdog_needs_pairing fleet snapshot', {
          err,
          phoneDigits: maskPhoneLast4(phoneDigits),
        });
      }
    }
    this.deps.onLog?.(
      `[FleetAutoHealWatchdog] Auto-heal ${maskPhoneLast4(phoneDigits)} -> ${result.status} (backup=${Boolean(backup)})`,
    );
    return result;
  }

  saveRotatingSnapshot(phoneDigits: string, nowMs = Date.now(), st?: SimAttemptState): string | null {
    const safeId = sanitizeVaultKey(phoneDigits);
    if (!safeId) return null;
    if (st?.lastSnapshotAtMs && nowMs - st.lastSnapshotAtMs < 5 * 60_000) {
      return null;
    }

    const sessionDir = path.join(this.deps.sessionsRoot, `session-${safeId}`);
    if (!validateSessionDirIntegrity(sessionDir).valid) {
      return null;
    }

    const simBackupDir = path.join(this.deps.backupsRoot, safeId);
    const snapName = `snap-${nowMs}`;
    const snapPath = writeAndPruneRotatingSnapshot({
      sessionDir,
      simBackupDir,
      snapName,
      maxRetained: MAX_RETAINED_SNAPSHOTS,
    });
    if (st) st.lastSnapshotAtMs = nowMs;

    void whatsAppFleetPersistenceService.recordLifecycleEvent({
      sessionId: `session-${safeId}`,
      phoneDigits: safeId,
      eventType: 'VAULT_BACKUP',
      authDirPath: sessionDir,
      reason: 'rotating_snapshot',
      metadata: { snapName },
    });

    return snapPath;
  }

  async recoverMasterNow(nowMs = Date.now()): Promise<RecoverMasterResult> {
    const master = this.deps.getFleetEntries().find((e) => isMasterSimEntry(e));
    if (!master) {
      return { found: false };
    }
    const st = this.getOrInitState(master.phoneDigits, nowMs);
    const result = await this.triggerBackupFirstReconnect(master.phoneDigits, st, nowMs);
    return {
      found: true,
      phoneDigits: maskPhoneLast4(master.phoneDigits),
      status: result.status,
      pairingCode: result.pairingCode ?? master.pairingCode ?? null,
    };
  }
}
