// Pure FP state resolver for WhatsApp Fleet lifecycle (AEG-042, AEG-046, AEG-043-P)

export type FleetSimStatus =
  | 'READY'
  | 'RECOVERING'
  | 'SYNCING'
  | 'NEEDS_PAIRING'
  | 'UNDER_REVIEW'
  | 'DISCONNECTED';

export interface SessionProbeInput {
  readonly maskedPhone: string;
  readonly currentStatus: FleetSimStatus;
  readonly hasLocalAuthDir: boolean;
  readonly verifiedSnapshots: number;
  readonly cooldownUntilMs: number | null;
  readonly nowMs: number;
  readonly isLockHeld: boolean;
}

export interface ReconnectDecision {
  readonly action:
    | 'SKIP_LOCKED'
    | 'SKIP_COOLDOWN'
    | 'RESTORE_VAULT'
    | 'BOOT_LOCAL'
    | 'ESCALATE_PAIRING';
  readonly nextStatus: FleetSimStatus;
  readonly needsPairing: boolean;
  readonly reason: string;
}

/**
 * Resolves the exact next state transition for a WhatsApp SIM before launching Chromium.
 */
export const resolveReconnectDecision = (input: SessionProbeInput): ReconnectDecision => {
  // 1. Prevent Chromium profile lock collisions
  if (input.isLockHeld) {
    return {
      action: 'SKIP_LOCKED',
      nextStatus: input.currentStatus,
      needsPairing: false,
      reason: `[${input.maskedPhone}] Single-flight mutex active; skipping duplicate boot`,
    };
  }

  // 2. Respect HTTP 429 / review cooldowns
  if (input.cooldownUntilMs !== null && input.cooldownUntilMs > input.nowMs) {
    return {
      action: 'SKIP_COOLDOWN',
      nextStatus: input.currentStatus,
      needsPairing: false,
      reason: `[${input.maskedPhone}] Cooldown active until ${new Date(input.cooldownUntilMs).toISOString()}`,
    };
  }

  // 3. Boot directly if LocalAuth session exists on disk
  if (input.hasLocalAuthDir) {
    return {
      action: 'BOOT_LOCAL',
      nextStatus: 'RECOVERING',
      needsPairing: false,
      reason: `[${input.maskedPhone}] Valid LocalAuth directory found; transitioning to RECOVERING`,
    };
  }

  // 4. Restore from SHA-256 verified vault if LocalAuth was wiped
  if (input.verifiedSnapshots > 0) {
    return {
      action: 'RESTORE_VAULT',
      nextStatus: 'RECOVERING',
      needsPairing: false,
      reason: `[${input.maskedPhone}] Restoring from verified vault snapshot`,
    };
  }

  // 5. Neither LocalAuth nor vault exists -> immediately flag NEEDS_PAIRING
  return {
    action: 'ESCALATE_PAIRING',
    nextStatus: 'NEEDS_PAIRING',
    needsPairing: true,
    reason: `[${input.maskedPhone}] No LocalAuth or vault snapshot; escalating to NEEDS_PAIRING`,
  };
};
