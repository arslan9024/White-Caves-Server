/**
 * simWakeRotation.fp.ts — Pure functional policy for Hybrid Wake-Window SIM Rotation.
 * Keeps MASTER always READY while rotating HUNTER/WORKER SIMs on demand for
 * outbound dispatch + periodic inbound catch-up sync windows.
 * AEG-042 (FP pure module, <350 lines) | AEG-047 (Strict TypeScript)
 */

export const HUNTER_SYNC_INTERVAL_MS = 30 * 60 * 1000;
export const HUNTER_SYNC_WINDOW_MS = 2 * 60 * 1000;

export interface SimRotationInput {
  readonly phoneDigits: string;
  readonly isMaster: boolean;
  readonly hasQueuedOutbound: boolean;
  readonly isDispatching: boolean;
  readonly lastSyncAtMs: number | null;
  readonly syncStartedAtMs: number | null;
  readonly nowMs: number;
}

export interface SimRotationDecision {
  readonly ok: true;
  readonly status: 'AWAKE_MASTER' | 'AWAKE_DISPATCH' | 'AWAKE_SYNC_WINDOW' | 'SLEEP_IDLE';
  readonly shouldBeAwake: boolean;
  readonly reason: string;
}

export function evaluateSimWakeRotation(input: SimRotationInput): SimRotationDecision {
  if (input.isMaster) {
    return {
      ok: true,
      status: 'AWAKE_MASTER',
      shouldBeAwake: true,
      reason: 'Primary Master stays READY 24/7 for inbound and closing.',
    };
  }

  if (input.hasQueuedOutbound || input.isDispatching) {
    return {
      ok: true,
      status: 'AWAKE_DISPATCH',
      shouldBeAwake: true,
      reason: 'Hunter SIM has active or queued outbound dispatch.',
    };
  }

  if (
    input.syncStartedAtMs !== null &&
    input.nowMs - input.syncStartedAtMs < HUNTER_SYNC_WINDOW_MS
  ) {
    return {
      ok: true,
      status: 'AWAKE_SYNC_WINDOW',
      shouldBeAwake: true,
      reason: 'Hunter SIM is inside its 2-minute inbound catch-up sync window.',
    };
  }

  if (
    input.lastSyncAtMs === null ||
    input.nowMs - input.lastSyncAtMs >= HUNTER_SYNC_INTERVAL_MS
  ) {
    return {
      ok: true,
      status: 'AWAKE_SYNC_WINDOW',
      shouldBeAwake: true,
      reason: 'Hunter SIM is due for its 30-minute inbound catch-up sync.',
    };
  }

  return {
    ok: true,
    status: 'SLEEP_IDLE',
    shouldBeAwake: false,
    reason: 'Hunter SIM is idle outside dispatch/sync windows; Chromium can sleep.',
  };
}
