/**
 * sessionHeartbeat.fp.ts — Non-blocking WhatsApp SIM heartbeat probing with
 * strict 3500ms Promise.race timeout, bounded concurrency (max 3), and
 * 2-consecutive-timeout escalation threshold.
 * AEG-042 (<350 lines) | AEG-046 (pure *.fp.ts) | AEG-043-P (masked IDs)
 */

import { maskPhoneLast4 } from './fleet/fleetTelemetryPayload.fp.js';

export const HEARTBEAT_TIMEOUT_MS = 3_500;
export const MAX_HEARTBEAT_CONCURRENCY = 3;
export const CONSECUTIVE_TIMEOUT_ESCALATION_THRESHOLD = 2;

export interface SimHeartbeatProbeInput {
  phoneDigits: string;
  getState: () => Promise<string | null>;
}

export interface SimHeartbeatProbeResult {
  phoneDigits: string;
  ok: boolean;
  state: string | null;
  latencyMs: number;
  timedOut: boolean;
}

export interface HeartbeatEscalationDecision {
  consecutiveTimeouts: number;
  shouldEscalate: boolean;
}

export async function probeSimHeartbeat(
  phoneDigits: string,
  getStateFn: () => Promise<string | null>,
  timeoutMs: number = HEARTBEAT_TIMEOUT_MS,
): Promise<SimHeartbeatProbeResult> {
  const startedAt = Date.now();
  const maskedId = maskPhoneLast4(phoneDigits);
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<{ timedOut: true }>((resolve) => {
    timer = setTimeout(() => resolve({ timedOut: true }), timeoutMs);
  });

  try {
    const raceResult = await Promise.race([
      getStateFn().then((state) => ({ timedOut: false as const, state })),
      timeoutPromise,
    ]);

    const latencyMs = Math.max(0, Date.now() - startedAt);
    if (raceResult.timedOut) {
      return {
        phoneDigits: maskedId,
        ok: false,
        state: null,
        latencyMs,
        timedOut: true,
      };
    }

    return {
      phoneDigits: maskedId,
      ok: raceResult.state === 'CONNECTED',
      state: raceResult.state,
      latencyMs,
      timedOut: false,
    };
  } catch {
    return {
      phoneDigits: maskedId,
      ok: false,
      state: null,
      latencyMs: Math.max(0, Date.now() - startedAt),
      timedOut: false,
    };
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export async function probeFleetHeartbeatsBounded(
  probes: readonly SimHeartbeatProbeInput[],
  concurrency: number = MAX_HEARTBEAT_CONCURRENCY,
  timeoutMs: number = HEARTBEAT_TIMEOUT_MS,
): Promise<SimHeartbeatProbeResult[]> {
  const results: SimHeartbeatProbeResult[] = new Array(probes.length);
  const workerCount = Math.max(1, Math.min(concurrency, probes.length || 1));
  let cursor = 0;

  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < probes.length) {
      const idx = cursor++;
      const item = probes[idx];
      const settled = await Promise.allSettled([
        probeSimHeartbeat(item.phoneDigits, item.getState, timeoutMs),
      ]);
      const first = settled[0];
      results[idx] =
        first.status === 'fulfilled'
          ? first.value
          : {
              phoneDigits: maskPhoneLast4(item.phoneDigits),
              ok: false,
              state: null,
              latencyMs: timeoutMs,
              timedOut: true,
            };
    }
  });

  await Promise.all(workers);
  return results;
}

export function evaluateHeartbeatEscalation(
  prevConsecutiveTimeouts: number,
  timedOut: boolean,
): HeartbeatEscalationDecision {
  if (!timedOut) {
    return { consecutiveTimeouts: 0, shouldEscalate: false };
  }
  const consecutiveTimeouts = Math.max(0, prevConsecutiveTimeouts) + 1;
  return {
    consecutiveTimeouts,
    shouldEscalate: consecutiveTimeouts >= CONSECUTIVE_TIMEOUT_ESCALATION_THRESHOLD,
  };
}
