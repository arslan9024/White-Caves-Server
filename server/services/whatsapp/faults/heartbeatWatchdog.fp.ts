/**
 * Pure FP Heartbeat Watchdog Evaluator & Sweep Planner (AEG-046)
 */

export const HEARTBEAT_STALE_THRESHOLD_MS = 60_000;
export const HEARTBEAT_WARNING_THRESHOLD_MS = 30_000;

export type HeartbeatSeverity = 'HEALTHY' | 'WARNING' | 'CRITICAL';

export interface HeartbeatHealthEvaluation {
  isStale: boolean;
  ageMs: number | null;
  severity: HeartbeatSeverity;
}

export interface SimHeartbeatRecord {
  phoneDigits: string;
  lastHeartbeatMs: number | null;
  status?: string;
}

/**
 * Pure evaluator determining whether a SIM heartbeat is stale (> 60,000 ms or missing).
 */
export function evaluateHeartbeatHealth(
  lastHeartbeatMs: number | null,
  nowMs: number = Date.now(),
): HeartbeatHealthEvaluation {
  if (lastHeartbeatMs === null || !Number.isFinite(lastHeartbeatMs)) {
    return {
      isStale: true,
      ageMs: null,
      severity: 'CRITICAL',
    };
  }

  const ageMs = Math.max(0, nowMs - lastHeartbeatMs);
  if (ageMs > HEARTBEAT_STALE_THRESHOLD_MS) {
    return {
      isStale: true,
      ageMs,
      severity: 'CRITICAL',
    };
  }

  if (ageMs > HEARTBEAT_WARNING_THRESHOLD_MS) {
    return {
      isStale: false,
      ageMs,
      severity: 'WARNING',
    };
  }

  return {
    isStale: false,
    ageMs,
    severity: 'HEALTHY',
  };
}

/**
 * Non-blocking watchdog sweep planner: selects stale SIM phoneDigits without mutating input map.
 */
export function selectStaleSimsForProbe(
  simsMap: ReadonlyMap<string, SimHeartbeatRecord>,
  nowMs: number = Date.now(),
): string[] {
  const stalePhoneDigits: string[] = [];
  for (const [phoneDigits, record] of simsMap.entries()) {
    const evalResult = evaluateHeartbeatHealth(record.lastHeartbeatMs, nowMs);
    if (evalResult.isStale) {
      stalePhoneDigits.push(phoneDigits);
    }
  }
  return stalePhoneDigits;
}
