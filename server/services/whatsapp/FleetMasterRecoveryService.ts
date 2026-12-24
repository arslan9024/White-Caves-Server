/**
 * FleetMasterRecoveryService.ts — Thin OOP orchestrator for Master SIM recovery.
 * Orchestrates winLockScrubber.fp.ts -> vaultArchive.fp.ts -> pairingCooldown.fp.ts
 * with an in-flight mutex per simId, Socket.IO cooldown telemetry, and atomic READY snapshots.
 * AEG-042 (<350 lines) | AEG-046 (OOP orchestrator) | AEG-043-P (Masked logs)
 */

import { createLogger } from '../../utils/logger.js';
import { FleetMasterBrowserLauncher } from './FleetMasterBrowserLauncher.js';
import { MASTER_SESSION_ID, maskSessionIdForLog, normalizeFleetDiskSessionId } from './sessionIdCodec.fp.js';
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

export interface MasterRecoveryOrchestratorResult {
  sessionId: string;
  maskedId: string;
  status: 'READY' | 'NEEDS_PAIRING' | 'FAILED' | 'COOLDOWN';
  restoredFromSnapshot: boolean;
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
    this.sessionId = normalizeFleetDiskSessionId(deps.masterSessionId ?? MASTER_SESSION_ID);
  }

  async recoverMaster(authTimeoutMs = 120_000): Promise<MasterRecoveryOrchestratorResult> {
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
      simId: maskedId,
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
        simId: maskedId,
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

    if (this.deps.sessionDirs?.length) {
      scrubStaleSessionLocks(this.deps.sessionDirs);
    }

    let warmup: VaultWarmupResult | undefined;
    if (this.deps.vaultDir) {
      warmup = resolveVaultOrWarmupSeed(
        this.deps.vaultDir,
        this.deps.legacyAuthCandidates ?? [],
      );
      this.deps.emitFleetStatus?.('whatsapp:vault_warmup', {
        simId: maskedId,
        fallbackAction: warmup.fallbackAction,
        reason: warmup.reason,
      });
    }

    recordPairAttempt(this.sessionId);
    const restoredFromSnapshot = this.deps.restoreSnapshot
      ? await this.deps.restoreSnapshot(this.sessionId)
      : false;

    const launch = await this.deps.launcher.launch(this.sessionId, authTimeoutMs);

    if (launch.status === 'READY') {
      clearPairingCooldown(this.sessionId);
      if (this.deps.vaultDir && this.deps.sessionDirs?.[0]) {
        try {
          captureAtomicVaultSnapshot(this.deps.sessionDirs[0], this.deps.vaultDir);
        } catch (err) {
          log.warn('Failed to capture atomic vault snapshot after READY', { err, simId: maskedId });
        }
      }
    }

    this.deps.emitFleetStatus?.('whatsapp:fleet_health', {
      simId: maskedId,
      status: launch.status,
      restoredFromSnapshot,
      ...(warmup ? { warmupReason: warmup.reason } : {}),
      ...(launch.errorDetail ? { errorDetail: launch.errorDetail } : {}),
    });

    return {
      sessionId: this.sessionId,
      maskedId,
      status: launch.status,
      restoredFromSnapshot,
      warmup,
      ...(launch.errorDetail ? { errorDetail: launch.errorDetail } : {}),
    };
  }
}
