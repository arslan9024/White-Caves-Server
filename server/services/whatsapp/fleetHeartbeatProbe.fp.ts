/**
 * fleetHeartbeatProbe.fp.ts — 2-minute active anti-freeze probe combining
 * client.getState(), Store.Conn.connected, event-loop tick drift, and RSS memory
 * threshold (950 MB) with a 10s timeout.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP)
 */

export const PROBE_INTERVAL_MS = 120_000;
export const PROBE_TIMEOUT_MS = 10_000;
export const MAX_RSS_MB = 950;
export const MAX_EVENT_LOOP_DRIFT_MS = 2_500;

export interface HeartbeatProbeTarget {
  getState(): Promise<string | null>;
  evaluateStoreConnected?(): Promise<boolean>;
}

export interface HeartbeatProbeMetrics {
  readonly state: string | null;
  readonly storeConnected: boolean;
  readonly eventLoopDriftMs: number;
  readonly rssMb: number;
}

export interface HeartbeatProbeResult {
  readonly healthy: boolean;
  readonly reason?:
    | 'PROBE_TIMEOUT'
    | 'STATE_NOT_CONNECTED'
    | 'STORE_DISCONNECTED'
    | 'EVENT_LOOP_FROZEN'
    | 'RSS_THRESHOLD_EXCEEDED'
    | 'PROBE_ERROR';
  readonly metrics?: HeartbeatProbeMetrics;
}

export function evaluateHeartbeatMetrics(
  metrics: HeartbeatProbeMetrics,
  maxRssMb = MAX_RSS_MB,
  maxDriftMs = MAX_EVENT_LOOP_DRIFT_MS,
): HeartbeatProbeResult {
  if (metrics.state !== 'CONNECTED') {
    return { healthy: false, reason: 'STATE_NOT_CONNECTED', metrics };
  }
  if (!metrics.storeConnected) {
    return { healthy: false, reason: 'STORE_DISCONNECTED', metrics };
  }
  if (metrics.eventLoopDriftMs > maxDriftMs) {
    return { healthy: false, reason: 'EVENT_LOOP_FROZEN', metrics };
  }
  if (metrics.rssMb > maxRssMb) {
    return { healthy: false, reason: 'RSS_THRESHOLD_EXCEEDED', metrics };
  }
  return { healthy: true, metrics };
}

async function measureEventLoopDriftMs(sampleDelayMs = 25): Promise<number> {
  const start = Date.now();
  await new Promise((r) => setTimeout(r, sampleDelayMs));
  return Math.max(0, Date.now() - start - sampleDelayMs);
}

export async function runActiveHeartbeatProbe(
  target: HeartbeatProbeTarget,
  options: { timeoutMs?: number; maxRssMb?: number; maxDriftMs?: number; rssMbOverride?: number } = {},
): Promise<HeartbeatProbeResult> {
  const timeoutMs = options.timeoutMs ?? PROBE_TIMEOUT_MS;
  let timer: NodeJS.Timeout | undefined;

  try {
    const metrics = await Promise.race([
      (async (): Promise<HeartbeatProbeMetrics> => {
        const [state, storeConnected, eventLoopDriftMs] = await Promise.all([
          target.getState(),
          target.evaluateStoreConnected ? target.evaluateStoreConnected() : Promise.resolve(true),
          measureEventLoopDriftMs(),
        ]);
        const rssMb =
          options.rssMbOverride ?? Math.round(process.memoryUsage().rss / (1024 * 1024));
        return { state, storeConnected, eventLoopDriftMs, rssMb };
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('PROBE_TIMEOUT')), timeoutMs);
      }),
    ]);

    return evaluateHeartbeatMetrics(metrics, options.maxRssMb, options.maxDriftMs);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      healthy: false,
      reason: msg === 'PROBE_TIMEOUT' ? 'PROBE_TIMEOUT' : 'PROBE_ERROR',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
