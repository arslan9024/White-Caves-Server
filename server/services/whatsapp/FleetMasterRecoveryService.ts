/**
 * FleetMasterRecoveryService.ts — Thin OOP orchestrator for Master SIM recovery.
 * Orchestrates winLockScrubber.fp.ts -> vaultArchive.fp.ts -> pairingCooldown.fp.ts
 * with an in-flight mutex per phoneDigits, Socket.IO cooldown telemetry, and atomic READY snapshots.
 * AEG-042 (<350 lines) | AEG-046 (OOP orchestrator) | AEG-043-P (Masked logs)
 */

import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from '../../utils/logger.js';
import { FleetMasterBrowserLauncher } from './FleetMasterBrowserLauncher.js';
import { MASTER_SESSION_ID, maskSessionIdForLog, normalizeFleetDiskSessionId } from './sessionIdCodec.fp.js';
import { cleanStaleChromiumLocks } from './chromiumLockHygiene.service.js';
import { scrubStaleSessionLocks } from './winLockScrubber.service.js';
import {
  captureAtomicVaultSnapshot,
  resolveVaultOrWarmupSeed,
  type VaultWarmupResult,
} from './vaultArchive.service.js';
import {
  clearPairingCooldown,
  evaluatePairingGate,
  recordPairAttempt,
  recordPairingCooldown429,
} from './pairingCooldown.fp.js';
import { FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from './fleet.constants.js';

const log = createLogger('FleetMasterRecoveryService');

export interface MasterRecoveryOrchestratorDeps {
  masterSessionId?: string;
  launcher: FleetMasterBrowserLauncher;
  vaultDir?: string;
  sessionDirs?: string[];
  legacyAuthCandidates?: string[];
  restoreSnapshot?: (sessionId: string) => Promise<boolean>;
  emitFleetStatus?: (event: string, payload: Record<string, unknown>) => void;
}

export const RECOVERY_STAGE_TIMEOUT_MS = 25_000;

export function canonicalizeMasterTarget(phoneOrSession: string): string {
  const raw = String(phoneOrSession ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  if (
    !raw ||
    raw === 'master' ||
    raw === FLEET_MASTER_SESSION_ID ||
    digits === FLEET_MASTER_PHONE_DIGITS ||
    digits === '0056'
  ) {
    return MASTER_SESSION_ID;
  }
  return normalizeFleetDiskSessionId(raw);
}

export interface MasterRecoveryOrchestratorResult {
  sessionId: string;
  maskedId: string;
  status: 'READY' | 'NEEDS_PAIRING' | 'FAILED' | 'COOLDOWN';
  restoredFromSnapshot: boolean;
  lastHeartbeatAt?: string;
  warmup?: VaultWarmupResult;
  remainingSeconds?: number;
  nextEligibleAtIso?: string;
  errorDetail?: string;
}

export class FleetMasterRecoveryService {
  private readonly sessionId: string;
  private readonly inFlightBySim = new Map<string, Promise<MasterRecoveryOrchestratorResult>>();
  private readonly retryTimers = new Map<string, NodeJS.Timeout>();

  constructor(private readonly deps: MasterRecoveryOrchestratorDeps) {
    this.sessionId = canonicalizeMasterTarget(deps.masterSessionId ?? MASTER_SESSION_ID);
  }

  async recoverMaster(authTimeoutMs = RECOVERY_STAGE_TIMEOUT_MS): Promise<MasterRecoveryOrchestratorResult> {
    const existing = this.inFlightBySim.get(this.sessionId);
    if (existing) {
      return existing;
    }

    const task = this.executeRecovery(authTimeoutMs).finally(() => {
      this.inFlightBySim.delete(this.sessionId);
    });
    this.inFlightBySim.set(this.sessionId, task);
    return task;
  }

  handleRateLimit429(retryAfterSeconds: number): void {
    const maskedId = maskSessionIdForLog(this.sessionId);
    const gate = recordPairingCooldown429(this.sessionId, retryAfterSeconds);
    this.deps.emitFleetStatus?.('whatsapp:pairing:cooldown', {
      phoneDigits: maskedId,
      remainingSeconds: gate.remainingSeconds,
      nextEligibleAtIso: gate.nextEligibleAtIso,
      reason: gate.reason ?? 'HTTP_429_RATE_LIMIT',
    });

    if (!this.retryTimers.has(this.sessionId)) {
      const timer = setTimeout(() => {
        this.retryTimers.delete(this.sessionId);
        void this.recoverMaster();
      }, gate.remainingSeconds * 1000);
      timer.unref?.();
      this.retryTimers.set(this.sessionId, timer);
    }
  }

  private async executeRecovery(authTimeoutMs: number): Promise<MasterRecoveryOrchestratorResult> {
    const maskedId = maskSessionIdForLog(this.sessionId);
    const gate = evaluatePairingGate(this.sessionId);

    if (!gate.allowed) {
      this.deps.emitFleetStatus?.('whatsapp:pairing:cooldown', {
        phoneDigits: maskedId,
        remainingSeconds: gate.remainingSeconds,
        nextEligibleAtIso: gate.nextEligibleAtIso,
        reason: gate.reason ?? 'COOLDOWN_ACTIVE',
      });
      return {
        sessionId: this.sessionId,
        maskedId,
        status: 'COOLDOWN',
        restoredFromSnapshot: false,
        remainingSeconds: gate.remainingSeconds,
        nextEligibleAtIso: gate.nextEligibleAtIso,
      };
    }

    const nowIso = new Date().toISOString();
    this.deps.emitFleetStatus?.('whatsapp:session:stage', {
      sessionId: this.sessionId,
      phoneDigits: maskedId,
      stage: 'RECOVERING',
      progress: 10,
      lastHeartbeatAt: nowIso,
    });

    if (this.deps.sessionDirs?.length) {
      scrubStaleSessionLocks(this.deps.sessionDirs);
      for (const dir of this.deps.sessionDirs) {
        await cleanStaleChromiumLocks(path.dirname(dir), path.basename(dir));
      }
    }

    this.deps.emitFleetStatus?.('whatsapp:session:stage', {
      sessionId: this.sessionId,
      phoneDigits: maskedId,
      stage: 'LOCK_HYGIENE_COMPLETE',
      progress: 35,
      lastHeartbeatAt: new Date().toISOString(),
    });

    let warmup: VaultWarmupResult | undefined;
    if (this.deps.vaultDir) {
      warmup = resolveVaultOrWarmupSeed(
        this.deps.vaultDir,
        this.deps.legacyAuthCandidates ?? [],
      );
      this.deps.emitFleetStatus?.('whatsapp:vault_warmup', {
        phoneDigits: maskedId,
        fallbackAction: warmup.fallbackAction,
        reason: warmup.reason,
      });
    }

    recordPairAttempt(this.sessionId);
    const restoredFromSnapshot = this.deps.restoreSnapshot
      ? await this.deps.restoreSnapshot(this.sessionId)
      : false;

    this.deps.emitFleetStatus?.('whatsapp:session:stage', {
      sessionId: this.sessionId,
      phoneDigits: maskedId,
      stage: 'LAUNCHING_BROWSER',
      progress: 70,
      lastHeartbeatAt: new Date().toISOString(),
    });

    const effectiveTimeoutMs = Math.min(Math.max(authTimeoutMs, 1_000), RECOVERY_STAGE_TIMEOUT_MS);
    let launch: { status: 'READY' | 'NEEDS_PAIRING' | 'FAILED'; errorDetail?: string };
    try {
      launch = await Promise.race([
        this.deps.launcher.launch(this.sessionId, effectiveTimeoutMs),
        new Promise<never>((_, reject) => {
          const timer = setTimeout(() => {
            reject(new Error(`RECOVERY_STAGE_TIMEOUT_${effectiveTimeoutMs}MS`));
          }, effectiveTimeoutMs);
          timer.unref?.();
        }),
      ]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const isCorruptOrTimeout =
        /ProtocolError|Execution context was destroyed|RECOVERY_STAGE_TIMEOUT/i.test(msg);
      if (isCorruptOrTimeout && this.deps.sessionDirs?.[0] && fs.existsSync(this.deps.sessionDirs[0])) {
        const backupsRoot = path.join(path.dirname(this.deps.sessionDirs[0]), '..', '.wwebjs_auth_backups');
        const archivePath = path.join(backupsRoot, `${this.sessionId}-${Date.now()}.corrupt`);
        try {
          fs.mkdirSync(backupsRoot, { recursive: true });
          fs.renameSync(this.deps.sessionDirs[0], archivePath);
          log.warn('Archived corrupt session folder after recovery failure', { phoneDigits: maskedId, reason: msg });
        } catch (archiveErr) {
          log.warn('Failed to archive corrupt session folder', { phoneDigits: maskedId, archiveErr });
        }
      }
      launch = { status: 'NEEDS_PAIRING', errorDetail: msg };
    }

    const heartbeatAt = new Date().toISOString();
    if (launch.status === 'READY') {
      clearPairingCooldown(this.sessionId);
      if (this.deps.vaultDir && this.deps.sessionDirs?.[0]) {
        try {
          captureAtomicVaultSnapshot(this.deps.sessionDirs[0], this.deps.vaultDir);
        } catch (err) {
          log.warn('Failed to capture atomic vault snapshot after READY', { err, phoneDigits: maskedId });
        }
      }
    }

    this.deps.emitFleetStatus?.('whatsapp:session:stage', {
      sessionId: this.sessionId,
      phoneDigits: maskedId,
      stage: launch.status,
      progress: 100,
      lastHeartbeatAt: heartbeatAt,
      ...(launch.errorDetail ? { errorDetail: launch.errorDetail } : {}),
    });

    this.deps.emitFleetStatus?.('whatsapp:fleet_health', {
      phoneDigits: maskedId,
      status: launch.status,
      restoredFromSnapshot,
      lastHeartbeatAt: heartbeatAt,
      ...(warmup ? { warmupReason: warmup.reason } : {}),
      ...(launch.errorDetail ? { errorDetail: launch.errorDetail } : {}),
    });

    return {
      sessionId: this.sessionId,
      maskedId,
      status: launch.status,
      restoredFromSnapshot,
      lastHeartbeatAt: heartbeatAt,
      warmup,
      ...(launch.errorDetail ? { errorDetail: launch.errorDetail } : {}),
    };
  }
}
