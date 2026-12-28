/**
 * fleetLifecycleSwitch.fp.ts — Pure exhaustive switch over all 7 WhatsApp Fleet lifecycle stages.
 * Maps (stage, outcome) -> deterministic next action & recovery policy.
 * AEG-042 (<350 lines, pure FP) | TURING-RETURN-STATUS-022 | TURING-HARDWARE-FAILFAST-020
 */

import type {
  FleetLifecycleResult,
  FleetLifecycleStage,
  FleetStageOutcome,
} from './fleetLifecycle.js';

export type FleetLifecycleAction =
  | 'PROCEED_TO_VAULT_RESTORE'
  | 'PROCEED_TO_LOCK_HYGIENE'
  | 'PROCEED_TO_ENGINE_LAUNCH'
  | 'PROCEED_TO_AUTH_OR_PAIR'
  | 'MARK_READY_AND_PERSIST_SNAPSHOT'
  | 'KEEP_ALIVE_HEARTBEAT'
  | 'PERSIST_SNAPSHOT_AND_CLOSE'
  | 'RETRY_TRANSIENT_ONCE'
  | 'FAIL_FAST_NEEDS_PAIRING'
  | 'CLEAN_ORPHAN_LOCKS_AND_RETRY';

export interface FleetLifecycleDecision {
  readonly stage: FleetLifecycleStage;
  readonly outcome: FleetStageOutcome;
  readonly action: FleetLifecycleAction;
  readonly shouldRetry: boolean;
  readonly reason: string;
}

/**
 * Exhaustive switch over all 7 FleetLifecycleStage cases.
 */
export function resolveFleetLifecycleAction(
  stage: FleetLifecycleStage,
  outcome: FleetStageOutcome,
): FleetLifecycleResult<FleetLifecycleDecision> {
  switch (stage) {
    case '1.SERVER_BOOT':
      return {
        ok: true,
        status: 'RESOLVED',
        data: {
          stage,
          outcome,
          action: outcome === 'FAIL' ? 'RETRY_TRANSIENT_ONCE' : 'PROCEED_TO_VAULT_RESTORE',
          shouldRetry: outcome === 'FAIL',
          reason: outcome === 'FAIL' ? 'Server boot transient failure' : 'Server boot initialized',
        },
      };

    case '2.VAULT_RESTORE':
      return {
        ok: true,
        status: 'RESOLVED',
        data: {
          stage,
          outcome,
          action: outcome === 'FAIL' ? 'FAIL_FAST_NEEDS_PAIRING' : 'PROCEED_TO_LOCK_HYGIENE',
          shouldRetry: false,
          reason:
            outcome === 'FAIL'
              ? 'Vault snapshot missing or SHA-256 quarantined — require fresh pairing'
              : 'Vault snapshot verified or skipped cleanly',
        },
      };

    case '3.LOCK_HYGIENE':
      return {
        ok: true,
        status: 'RESOLVED',
        data: {
          stage,
          outcome,
          action:
            outcome === 'FAIL' ? 'CLEAN_ORPHAN_LOCKS_AND_RETRY' : 'PROCEED_TO_ENGINE_LAUNCH',
          shouldRetry: outcome === 'FAIL',
          reason:
            outcome === 'FAIL'
              ? 'Stale Chromium lock or orphan PID detected'
              : 'Chromium profile locks clean',
        },
      };

    case '4.ENGINE_LAUNCH':
      return {
        ok: true,
        status: 'RESOLVED',
        data: {
          stage,
          outcome,
          action: outcome === 'FAIL' ? 'RETRY_TRANSIENT_ONCE' : 'PROCEED_TO_AUTH_OR_PAIR',
          shouldRetry: outcome === 'FAIL',
          reason:
            outcome === 'FAIL'
              ? 'Puppeteer/Chromium launch transient error'
              : 'Chromium engine launched',
        },
      };

    case '5.AUTH_OR_PAIR':
      return {
        ok: true,
        status: 'RESOLVED',
        data: {
          stage,
          outcome,
          action:
            outcome === 'OK' ? 'MARK_READY_AND_PERSIST_SNAPSHOT' : 'FAIL_FAST_NEEDS_PAIRING',
          shouldRetry: false,
          reason:
            outcome === 'OK'
              ? 'Session authenticated — persist vault snapshot'
              : 'Auth expired or QR required — fail-fast per TURING-HARDWARE-FAILFAST-020',
        },
      };

    case '6.ACTIVE_HEARTBEAT':
      return {
        ok: true,
        status: 'RESOLVED',
        data: {
          stage,
          outcome,
          action: outcome === 'FAIL' ? 'RETRY_TRANSIENT_ONCE' : 'KEEP_ALIVE_HEARTBEAT',
          shouldRetry: outcome === 'FAIL',
          reason:
            outcome === 'FAIL'
              ? 'Socket heartbeat dropped — attempt bounded transient reconnect'
              : 'SIM socket healthy',
        },
      };

    case '7.GRACEFUL_SHUTDOWN':
      return {
        ok: true,
        status: 'RESOLVED',
        data: {
          stage,
          outcome,
          action: 'PERSIST_SNAPSHOT_AND_CLOSE',
          shouldRetry: false,
          reason: 'Persist session snapshot before closing Chromium on shutdown/nodemon restart',
        },
      };
  }
}
