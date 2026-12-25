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
import { evaluateAlternatingHourShift } from './scheduleGuard.fp.js';
import {
  isMasterSimEntry,
  purgeStaleChromiumLocks,
  shouldAutoHealSim,
  sortFleetSimsMasterFirst,
  validateSessionDirIntegrity,
} from './sessionRecovery.service.js';
import {
  selectValidSnapshotWithRollback,
  writeSnapshotManifest,
} from './snapshotChecksum.service.js';
import { maskPhoneLast4 } from './fleet/fleetTelemetryPayload.fp.js';
import { getSocketServer } from '../socketServer.js';
import {
  evaluateHeartbeatEscalation,
  MAX_HEARTBEAT_CONCURRENCY,
  probeFleetHeartbeatsBounded,
} from './sessionHeartbeat.fp.js';
import { whatsAppFleetPersistenceService } from './WhatsAppFleetPersistenceService.js';
import type {
  WatchdogSimEntry,
  VaultRollbackEvent,
  WatchdogDeps,
  SimAttemptState,
} from './FleetAutoHealWatchdog.types.js';
import { MAX_RETAINED_SNAPSHOTS, PROBE_TIMEOUT_MS } from './FleetAutoHealWatchdog.constants.js';

const log = createLogger('FleetAutoHealWatchdog');

export type { WatchdogSimEntry, VaultRollbackEvent, WatchdogDeps };

const TRANSIENT_SNAPSHOT_EXCLUDES = new Set([
  'SingletonLock',
  'SingletonSocket',
  'SingletonCookie',
  'Lockfile',
  'DevToolsActivePort',
  'GPUCache',
  'Code Cache',
  'Crashpad',
  'ShaderCache',
]);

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
        .filter((e) => !this.pausedSessions.has(e.simId));
      const probes = entries.map((e) => ({
        simId: e.simId,
        getState: async () => ((await this.deps.probeSimHeartbeat!(e.simId)) ? 'CONNECTED' : 'DISCONNECTED'),
      }));
      const results = await probeFleetHeartbeatsBounded(
        probes,
        MAX_HEARTBEAT_CONCURRENCY,
        PROBE_TIMEOUT_MS,
      );
      for (let i = 0; i < entries.length; i++) {
        const simId = entries[i].simId;
        const failed = !results[i]?.ok;
        const prev = this.consecutiveProbeFailures.get(simId) ?? 0;
        const decision = evaluateHeartbeatEscalation(prev, failed);
        this.consecutiveProbeFailures.set(simId, decision.consecutiveTimeouts);
        if (decision.shouldEscalate) {
          this.deps.onSimStaleHeartbeat?.(simId);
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

  private getOrInitState(simId: string, nowMs: number): SimAttemptState {
    const today = new Date(nowMs).toISOString().slice(0, 10);
    const existing = this.state.get(simId);
    if (!existing) {
      const fresh: SimAttemptState = {
        lastStatus: 'UNKNOWN',
        attemptCount: 0,
        dailyPairingCount: 0,
        dailyResetDay: today,
      };
      this.state.set(simId, fresh);
      return fresh;
    }
    if (existing.dailyResetDay !== today) {
      existing.dailyPairingCount = 0;
      existing.dailyResetDay = today;
    }
    return existing;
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
      const st = this.getOrInitState(entry.simId, nowMs);
      const prevStatus = st.lastStatus;
      st.lastStatus = entry.status;

      if (entry.status === 'READY') {
        if (!isMasterSimEntry(entry) && this.deps.teardownOffShiftSim) {
          const simNumMatch = entry.simId.match(/(\d+)/);
          const simIndex = simNumMatch ? Number.parseInt(simNumMatch[1], 10) : 1;
          const shift = evaluateAlternatingHourShift(simIndex, nowMs);
          if (!shift.allowed) {
            this.deps.onLog?.(
              `[FleetAutoHealWatchdog] Off-shift teardown for ${maskPhoneLast4(entry.simId)} (${shift.reason})`,
            );
            await this.deps.teardownOffShiftSim(entry.simId).catch(() => undefined);
            continue;
          }
        }
        if (this.deps.probeSimHeartbeat) {
          const alive = await this.deps.probeSimHeartbeat(entry.simId).catch(() => false);
          if (!alive) {
            st.consecutiveProbeFailures = (st.consecutiveProbeFailures ?? 0) + 1;
            if (st.consecutiveProbeFailures < 3) {
              this.deps.onLog?.(
                `[FleetAutoHealWatchdog] Heartbeat probe miss ${st.consecutiveProbeFailures}/3 for ${maskPhoneLast4(entry.simId)} (holding READY)`,
              );
              continue;
            }
            st.lastStatus = 'STALE_HEARTBEAT';
            this.deps.onSimStaleHeartbeat?.(entry.simId);
            void whatsAppFleetPersistenceService.recordLifecycleEvent({ sessionId: entry.simId, simId: entry.simId, eventType: 'DISCONNECT', state: 'DISCONNECTED', reason: 'stale_heartbeat' });
            this.deps.onLog?.(
              `[FleetAutoHealWatchdog] Heartbeat probe failed for ${maskPhoneLast4(entry.simId)} -> STALE_HEARTBEAT`,
            );
            const decision = shouldAutoHealSim(
              {
                simId: entry.simId,
                status: 'STALE_HEARTBEAT',
                underReview: entry.underReview,
                lastAttemptMs: st.lastAttemptMs,
                attemptCount: st.attemptCount,
                dailyPairingCount: st.dailyPairingCount,
              },
              nowMs,
            );
            if (decision.shouldHeal) {
              await this.triggerBackupFirstReconnect(entry.simId, st, nowMs);
            }
            continue;
          }
        }
        st.attemptCount = 0;
        st.consecutiveProbeFailures = 0;
        void whatsAppFleetPersistenceService.recordHeartbeat({ sessionId: entry.simId, simId: entry.simId, state: 'READY', nowMs });
        this.saveRotatingSnapshot(entry.simId, nowMs, st);
        continue;
      }

      const isMaster = isMasterSimEntry(entry);
      const droppedFromReady =
        prevStatus === 'READY' &&
        (entry.status === 'DISCONNECTED' || entry.status === 'STALE_HEARTBEAT');

      if (!isMaster && !droppedFromReady) {
        continue;
      }

      if (!isMaster) {
        const simNumMatch = entry.simId.match(/(\d+)/);
        const simIndex = simNumMatch ? Number.parseInt(simNumMatch[1], 10) : 1;
        const shift = evaluateAlternatingHourShift(simIndex, nowMs);
        if (!shift.allowed) {
          continue;
        }
      }

      const decision = shouldAutoHealSim(
        {
          simId: entry.simId,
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

      await this.triggerBackupFirstReconnect(entry.simId, st, nowMs);
    }
  }

  private async triggerBackupFirstReconnect(
    simId: string,
    st: SimAttemptState,
    nowMs: number,
  ): Promise<{ status: string; pairingCode?: string | null }> {
    const safeId = simId.replace(/[^a-zA-Z0-9_-]/g, '').replace(/^session-/, '');
    const sessionDir = path.join(this.deps.sessionsRoot, `session-${safeId}`);
    purgeStaleChromiumLocks(sessionDir);

    const { selected: backup, rolledBackFrom } = selectValidSnapshotWithRollback(
      this.deps.backupsRoot,
      simId,
    );
    if (rolledBackFrom.length > 0) {
      const rollbackEvent: VaultRollbackEvent = {
        simId: maskPhoneLast4(simId),
        rolledBackFrom,
        restoredSnapshot: backup?.name ?? null,
        timestamp: new Date(nowMs).toISOString(),
      };
      this.deps.onVaultRollback?.(rollbackEvent);
      try {
        const sock = getSocketServer() as unknown as {
          emit?: (ev: string, data: unknown) => void;
        } | null;
        sock?.emit?.('whatsapp:vault:rollback', rollbackEvent);
      } catch (err) {
        log.warn('Failed to emit whatsapp:vault:rollback socket event', { err, simId: maskPhoneLast4(simId) });
      }
      this.deps.onLog?.(
        `[FleetAutoHealWatchdog] Vault rollback for ${maskPhoneLast4(simId)}: skipped [${rolledBackFrom.join(', ')}], restored=${backup?.name ?? 'none'}`,
      );
    }

    if (backup && !validateSessionDirIntegrity(sessionDir).valid) {
      fs.mkdirSync(sessionDir, { recursive: true });
      fs.cpSync(backup.fullPath, sessionDir, { recursive: true, force: true });
    }

    st.lastAttemptMs = nowMs;
    st.attemptCount += 1;

    const result = await this.deps.reconnectSim(simId, Boolean(backup));
    if (result.status === 'NEEDS_PAIRING') {
      st.dailyPairingCount += 1;
      try {
        fleetStateBroadcaster.broadcastSnapshot('watchdog_needs_pairing');
      } catch (err) {
        log.warn('Failed to broadcast watchdog_needs_pairing fleet snapshot', { err, simId: maskPhoneLast4(simId) });
      }
    }
    this.deps.onLog?.(
      `[FleetAutoHealWatchdog] Auto-heal ${maskPhoneLast4(simId)} -> ${result.status} (backup=${Boolean(backup)})`,
    );
    return result;
  }

  saveRotatingSnapshot(simId: string, nowMs = Date.now(), st?: SimAttemptState): string | null {
    const safeId = simId.replace(/[^a-zA-Z0-9_-]/g, '').replace(/^session-/, '');
    if (!safeId) return null;

    if (st?.lastSnapshotAtMs && nowMs - st.lastSnapshotAtMs < 5 * 60_000) {
      return null;
    }

    const sessionDir = path.join(this.deps.sessionsRoot, `session-${safeId}`);
    if (!validateSessionDirIntegrity(sessionDir).valid) {
      return null;
    }

    const simBackupDir = path.join(this.deps.backupsRoot, safeId);
    fs.mkdirSync(simBackupDir, { recursive: true });

    const snapName = `snap-${nowMs}`;
    const snapPath = path.join(simBackupDir, snapName);
    fs.cpSync(sessionDir, snapPath, {
      recursive: true,
      force: true,
      filter: (src) => !TRANSIENT_SNAPSHOT_EXCLUDES.has(path.basename(src)),
    });
    writeSnapshotManifest(snapPath);
    if (st) st.lastSnapshotAtMs = nowMs;

    const dirs = fs
      .readdirSync(simBackupDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => {
        const full = path.join(simBackupDir, d.name);
        return { full, mtimeMs: fs.statSync(full).mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    for (const old of dirs.slice(MAX_RETAINED_SNAPSHOTS)) {
      fs.rmSync(old.full, { recursive: true, force: true });
    }
    void whatsAppFleetPersistenceService.recordLifecycleEvent({ sessionId: simId, simId, eventType: 'VAULT_BACKUP', authDirPath: sessionDir, reason: 'rotating_snapshot', metadata: { snapName } });

    return snapPath;
  }

  async recoverMasterNow(nowMs = Date.now()): Promise<{
    found: boolean;
    simId?: string;
    status?: string;
    pairingCode?: string | null;
  }> {
    const master = this.deps.getFleetEntries().find((e) => isMasterSimEntry(e));
    if (!master) {
      return { found: false };
    }
    const st = this.getOrInitState(master.simId, nowMs);
    const result = await this.triggerBackupFirstReconnect(master.simId, st, nowMs);
    return {
      found: true,
      simId: maskPhoneLast4(master.simId),
      status: result.status,
      pairingCode: result.pairingCode ?? master.pairingCode ?? null,
    };
  }
}
