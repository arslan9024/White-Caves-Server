export type SimHealthStatus = 'HEALTHY' | 'PAIRING_REQUIRED' | 'RATE_PACING_WAIT' | 'EXPIRY_WARNING';

export interface SimStabilityInput {
  readonly sessionId: string;
  readonly lastErrorCode?: number | string | null;
  readonly lastOutboundAtMs?: number | null;
  readonly lastSeenAtMs?: number | null;
  readonly nowMs?: number;
}

export interface SimStabilityResult {
  readonly ok: boolean;
  readonly status: SimHealthStatus;
  readonly canSendOutbound: boolean;
  readonly waitMs: number;
  readonly reason?: string;
}

const MIN_PACING_MS = 55_000;
const HEARTBEAT_WARN_MS = 12 * 24 * 60 * 60 * 1000;

export function evaluateSimStability(input: SimStabilityInput): SimStabilityResult {
  const now = input.nowMs ?? Date.now();
  const errStr = String(input.lastErrorCode ?? '').toLowerCase();

  if (errStr === '401' || errStr.includes('logged_out') || errStr.includes('unlinked')) {
    return {
      ok: false,
      status: 'PAIRING_REQUIRED',
      canSendOutbound: false,
      waitMs: 0,
      reason: '401/logged_out detected; fail-fast to PAIRING_REQUIRED',
    };
  }

  if (input.lastOutboundAtMs != null) {
    const elapsed = now - input.lastOutboundAtMs;
    if (elapsed < MIN_PACING_MS) {
      return {
        ok: true,
        status: 'RATE_PACING_WAIT',
        canSendOutbound: false,
        waitMs: MIN_PACING_MS - elapsed,
        reason: 'Per-SIM 55s warm-up pacing active',
      };
    }
  }

  if (input.lastSeenAtMs != null && now - input.lastSeenAtMs > HEARTBEAT_WARN_MS) {
    return {
      ok: true,
      status: 'EXPIRY_WARNING',
      canSendOutbound: true,
      waitMs: 0,
      reason: 'Primary phone heartbeat >12 days old; approaching 14-day expiry',
    };
  }

  return { ok: true, status: 'HEALTHY', canSendOutbound: true, waitMs: 0 };
}
