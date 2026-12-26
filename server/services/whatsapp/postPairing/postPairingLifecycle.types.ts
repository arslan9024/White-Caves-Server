/**
 * postPairingLifecycle.types.ts — Contracts for the 12-Point Post-Pairing Lifecycle Switch.
 * AEG-042 (12-Way Types) | TURING-RETURN-STATUS-022
 */

export type PostPairingStage =
  | 'AUTHENTICATED'
  | 'FLUSHING_AUTH'
  | 'VAULT_SNAPSHOTTED'
  | 'READY'
  | 'NEEDS_PAIRING'
  | 'RECONNECTING';

export interface PostPairingContext {
  readonly accountKey: string;
  readonly diskSessionId: string;
  readonly maskedId: string;
}

export interface PostPairingStepResult<T = unknown> {
  readonly ok: boolean;
  readonly status: string;
  readonly data?: T;
  readonly error?: string;
}

export interface PostPairingLifecycleSwitchResult {
  readonly ok: boolean;
  readonly status: PostPairingStage;
  readonly accountKey: string;
  readonly diskSessionId: string;
  readonly lastHeartbeatAt: string;
  readonly completedSteps: readonly string[];
}
