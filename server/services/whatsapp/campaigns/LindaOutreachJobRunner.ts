/**
 * LindaOutreachJobRunner.ts
 * Slim OOP Orchestrator (< 250 lines, AEG-042 / AEG-046) coordinating:
 *   1. Master session resolution (`masterSessionResolver.fp.ts`, AEG-043-P)
 *   2. Stale lock hygiene (`sessionLockHygiene.fp.ts`) + vault restore (`vaultSnapshotRestore.service.ts`)
 *   3. Single-flight auto-reconnect mutex (prevents duplicate concurrent reconnect races)
 *   4. Asia/Dubai schedule guard (`lindaOutreachScheduleGuard.fp.ts`)
 *   5. Structured Socket.IO telemetry (`whatsapp:fleet:update`, `whatsapp:pairing:code`)
 */

import path from 'node:path';
import { createLogger } from '../../../utils/logger.js';
import {
  maskSessionIdForLog,
  resolveCanonicalMasterSessionId,
  type MasterSessionState,
} from '../session/masterSessionResolver.fp.js';
import { cleanSessionLockArtifacts } from '../session/sessionLockHygiene.service.js';
import { VaultSnapshotRestoreService } from '../session/vaultSnapshotRestore.service.js';
import {
  evaluateLindaOutreachSchedule,
  type ScheduleGuardDecision,
} from './lindaOutreachScheduleGuard.fp.js';

const log = createLogger('LindaOutreachJobRunner');

export interface FleetTelemetryEmitter {
  emitFleetUpdate: (payload: {
    sessionId: string;
    state: MasterSessionState;
    timestamp: string;
  }) => void;
  emitPairingCode: (payload: {
    sessionId: string;
    reason: string;
    timestamp: string;
  }) => void;
}

export interface ReconnectDependencies {
  sessionsBaseDir: string;
  vaultBaseDir: string;
  isSessionReady: (canonicalSessionId: string) => boolean;
  connectSession: (canonicalSessionId: string) => Promise<void>;
  telemetry?: FleetTelemetryEmitter;
}

export interface ReconnectOutcome {
  canonicalSessionId: string;
  maskedId: string;
  state: MasterSessionState;
  scheduleDecision: ScheduleGuardDecision;
}

export class LindaOutreachJobRunner {
  private readonly vaultService: VaultSnapshotRestoreService;
  private reconnectMutex: Promise<ReconnectOutcome> | null = null;

  constructor(private readonly deps: ReconnectDependencies) {
    this.vaultService = new VaultSnapshotRestoreService(
      deps.vaultBaseDir,
      deps.sessionsBaseDir
    );
  }

  /**
   * Single-flight auto-reconnect for `***0056` / `session-master`.
   * Prevents duplicate concurrent reconnect races.
   */
  public async ensureMasterConnected(
    rawIdentifier = '***0056',
    now: Date = new Date()
  ): Promise<ReconnectOutcome> {
    if (this.reconnectMutex) {
      return this.reconnectMutex;
    }

    const run = this.executeReconnect(rawIdentifier, now).finally(() => {
      if (this.reconnectMutex === run) {
        this.reconnectMutex = null;
      }
    });

    this.reconnectMutex = run;
    return run;
  }

  private async executeReconnect(
    rawIdentifier: string,
    now: Date
  ): Promise<ReconnectOutcome> {
    const canonicalSessionId = resolveCanonicalMasterSessionId(rawIdentifier);
    const maskedId = maskSessionIdForLog(canonicalSessionId);
    const scheduleDecision = evaluateLindaOutreachSchedule(now);

    if (this.deps.isSessionReady(canonicalSessionId)) {
      this.emitFleetState(maskedId, 'READY');
      return { canonicalSessionId, maskedId, state: 'READY', scheduleDecision };
    }

    const lockResult = cleanSessionLockArtifacts(
      this.deps.sessionsBaseDir,
      canonicalSessionId
    );
    if (lockResult.removed.length > 0) {
      log.info(
        `Cleared ${lockResult.removed.length} stale lock artifact(s) for ${maskedId}`
      );
    }

    const vaultResult = this.vaultService.restoreOrFallback(canonicalSessionId);
    if (!vaultResult.restored && vaultResult.state === 'NEEDS_PAIRING') {
      log.warn(`Vault unavailable for ${maskedId}: ${vaultResult.reason}`);
      this.emitFleetState(maskedId, 'NEEDS_PAIRING');
      this.deps.telemetry?.emitPairingCode({
        sessionId: maskedId,
        reason: vaultResult.reason,
        timestamp: new Date().toISOString(),
      });
      return {
        canonicalSessionId,
        maskedId,
        state: 'NEEDS_PAIRING',
        scheduleDecision,
      };
    }

    log.info(`Auto-reconnecting saved Linda WhatsApp session ${maskedId}...`);
    await this.deps.connectSession(canonicalSessionId);
    this.emitFleetState(maskedId, 'READY');

    return {
      canonicalSessionId,
      maskedId,
      state: 'READY',
      scheduleDecision,
    };
  }

  /**
   * Executes an outbound outreach job only when the Asia/Dubai schedule guard allows it.
   */
  public async runScheduledOutreach<T>(
    jobFn: () => Promise<T>,
    now: Date = new Date()
  ): Promise<{ executed: boolean; decision: ScheduleGuardDecision; result?: T }> {
    const decision = evaluateLindaOutreachSchedule(now);
    if (!decision.allowed) {
      log.info(`Outreach paused (${decision.reason}); next window: ${decision.nextWindowIso}`);
      return { executed: false, decision };
    }
    const result = await jobFn();
    return { executed: true, decision, result };
  }

  private emitFleetState(maskedId: string, state: MasterSessionState): void {
    this.deps.telemetry?.emitFleetUpdate({
      sessionId: maskedId,
      state,
      timestamp: new Date().toISOString(),
    });
  }
}

export function createDefaultLindaOutreachJobRunner(
  isSessionReady: (canonicalSessionId: string) => boolean,
  connectSession: (canonicalSessionId: string) => Promise<void>
): LindaOutreachJobRunner {
  const root = process.cwd();
  return new LindaOutreachJobRunner({
    sessionsBaseDir: path.resolve(root, process.env.LINDA_SESSIONS_PATH || './.linda-sessions'),
    vaultBaseDir: path.resolve(root, process.env.LINDA_VAULT_PATH || './.linda-vault'),
    isSessionReady,
    connectSession,
  });
}
