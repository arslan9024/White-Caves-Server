// ============================================================================
// FILE: White-Caves-Server/server/services/whatsapp/fleet/pairingContext.fp.ts
// AEGIS V6.0 | Pure FP Diagnostic Snapshot & View Resolver (< 350 lines)
// ============================================================================

export type PairingModalView = 'ONBOARDING' | 'RECOVERY' | 'HEALTH';

export interface PairingContextInput {
  readonly phoneDigits: string;
  readonly phoneMasked: string;
  readonly status: string;
  readonly lastHeartbeatAt: string | null;
  readonly sessionExists: boolean;
  readonly activeStage: string | null;
}

export interface PairingContextSnapshot extends PairingContextInput {
  readonly heartbeatAgeMs: number | null;
  readonly recommendedView: PairingModalView;
}

const HEARTBEAT_STALE_THRESHOLD_MS = 60_000;

export function computeHeartbeatAgeMs(
  lastHeartbeatAt: string | null,
  nowMs: number = Date.now(),
): number | null {
  if (!lastHeartbeatAt) return null;
  const parsed = Date.parse(lastHeartbeatAt);
  if (Number.isNaN(parsed)) return null;
  return Math.max(0, nowMs - parsed);
}

export function resolveRecommendedPairingView(
  status: string,
  sessionExists: boolean,
  heartbeatAgeMs: number | null,
): PairingModalView {
  const normalized = status.toUpperCase();
  if (
    normalized === 'NEEDS_PAIRING' ||
    normalized === 'LOGGED_OUT' ||
    !sessionExists
  ) {
    return 'ONBOARDING';
  }

  if (
    normalized === 'DISCONNECTED' ||
    normalized === 'TIMEOUT' ||
    (sessionExists && heartbeatAgeMs !== null && heartbeatAgeMs > HEARTBEAT_STALE_THRESHOLD_MS)
  ) {
    return 'RECOVERY';
  }

  if (
    normalized === 'READY' ||
    normalized === 'UNDER_REVIEW' ||
    normalized === 'COOLDOWN'
  ) {
    return 'HEALTH';
  }

  return 'RECOVERY';
}

export function buildPairingContextSnapshot(
  input: PairingContextInput,
  nowMs: number = Date.now(),
): PairingContextSnapshot {
  const heartbeatAgeMs = computeHeartbeatAgeMs(input.lastHeartbeatAt, nowMs);
  const recommendedView = resolveRecommendedPairingView(
    input.status,
    input.sessionExists,
    heartbeatAgeMs,
  );
  return {
    ...input,
    heartbeatAgeMs,
    recommendedView,
  };
}
