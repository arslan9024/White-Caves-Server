/**
 * FleetSecondaryRecoveryService.ts — Thin OOP orchestrator for secondary fleet SIM recovery/pairing.
 * Reuses sessionIdCodec.fp.ts and FleetBrowserLauncher.ts for consistent, non-truncating
 * session resolution and AEG-043-P masked Socket.IO diagnostics.
 * AEG-042 (<350 lines) | AEG-046 (OOP orchestrator) | AEG-043-P (Masked logs)
 */

import { FleetBrowserLauncher } from './FleetBrowserLauncher.js';
import { maskSessionIdForLog, normalizeSessionId } from './sessionIdCodec.fp.js';

export interface SecondaryRecoveryDeps {
  launcher: FleetBrowserLauncher;
  emitFleetStatus?: (event: string, payload: Record<string, unknown>) => void;
}

export interface SecondaryRecoveryResult {
  sessionId: string;
  maskedId: string;
  status: 'READY' | 'NEEDS_PAIRING' | 'FAILED';
  errorDetail?: string;
}

export class FleetSecondaryRecoveryService {
  constructor(private readonly deps: SecondaryRecoveryDeps) {}

  async recoverSecondary(rawSessionId: string, authTimeoutMs = 120_000): Promise<SecondaryRecoveryResult> {
    const sessionId = normalizeSessionId(rawSessionId);
    const maskedId = maskSessionIdForLog(sessionId);
    const launch = await this.deps.launcher.launch(sessionId, authTimeoutMs);

    this.deps.emitFleetStatus?.('whatsapp:fleet_health', {
      phoneDigits: maskedId,
      status: launch.status,
      ...(launch.errorDetail ? { errorDetail: launch.errorDetail } : {}),
    });

    return {
      sessionId,
      maskedId,
      status: launch.status,
      ...(launch.errorDetail ? { errorDetail: launch.errorDetail } : {}),
    };
  }
}
