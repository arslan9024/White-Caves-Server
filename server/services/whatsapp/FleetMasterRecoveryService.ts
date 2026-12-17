/**
 * FleetMasterRecoveryService.ts — Thin OOP orchestrator for Master SIM recovery.
 * Delegates sessionId validation to sessionIdCodec.fp.ts and browser startup
 * to FleetMasterBrowserLauncher.ts, emitting real-time Socket.IO fleet status events.
 * AEG-042 (<350 lines) | AEG-046 (OOP orchestrator) | AEG-043-P (Masked logs)
 */

import { FleetMasterBrowserLauncher } from './FleetMasterBrowserLauncher.js';
import { MASTER_SESSION_ID, maskSessionIdForLog, normalizeSessionId } from './sessionIdCodec.fp.js';

export interface MasterRecoveryOrchestratorDeps {
  masterSessionId?: string;
  launcher: FleetMasterBrowserLauncher;
  restoreSnapshot?: (sessionId: string) => Promise<boolean>;
  emitFleetStatus?: (event: string, payload: Record<string, unknown>) => void;
}

export interface MasterRecoveryOrchestratorResult {
  sessionId: string;
  maskedId: string;
  status: 'READY' | 'NEEDS_PAIRING' | 'FAILED';
  restoredFromSnapshot: boolean;
  errorDetail?: string;
}

export class FleetMasterRecoveryService {
  private readonly sessionId: string;

  constructor(private readonly deps: MasterRecoveryOrchestratorDeps) {
    this.sessionId = normalizeSessionId(deps.masterSessionId ?? MASTER_SESSION_ID);
  }

  async recoverMaster(authTimeoutMs = 120_000): Promise<MasterRecoveryOrchestratorResult> {
    const maskedId = maskSessionIdForLog(this.sessionId);
    const restoredFromSnapshot = this.deps.restoreSnapshot
      ? await this.deps.restoreSnapshot(this.sessionId)
      : false;

    const launch = await this.deps.launcher.launch(this.sessionId, authTimeoutMs);

    this.deps.emitFleetStatus?.('whatsapp:fleet_health', {
      simId: maskedId,
      status: launch.status,
      restoredFromSnapshot,
      ...(launch.errorDetail ? { errorDetail: launch.errorDetail } : {}),
    });

    return {
      sessionId: this.sessionId,
      maskedId,
      status: launch.status,
      restoredFromSnapshot,
      ...(launch.errorDetail ? { errorDetail: launch.errorDetail } : {}),
    };
  }
}
