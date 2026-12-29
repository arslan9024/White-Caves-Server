/**
 * sequenceIndex: 1.1.8.1.1.1419.1.3.1 — Linda WhatsApp Fleet · Recover · Types
 * fleetAutoRecovery.types.ts — Types for event-driven staggered WhatsApp fleet auto-recovery.
 * AEG-042 (<350 lines)
 */

export type AutoRecoveryTrigger = 'SERVER_BOOT' | 'DISCONNECTED' | 'LOCK_CONFLICT';

export interface AutoRecoveryAttemptState {
  readonly attempts: number;
  readonly lastAttemptAtMs: number | null;
  readonly circuitOpen: boolean;
}

export interface AutoRecoveryDecision {
  readonly shouldRecover: boolean;
  readonly reason: 'ALLOWED' | 'CIRCUIT_OPEN' | 'MAX_ATTEMPTS_REACHED';
  readonly delayMs: number;
  readonly nextAttempt: number;
}

export interface AutoRecoveryDeps {
  readonly recoverSim: (phoneDigits: string) => Promise<boolean>;
  readonly logger?: {
    info: (msg: string) => void;
    warn: (msg: string) => void;
  };
}
