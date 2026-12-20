// server/services/whatsapp/fleet/fleetTruthProbe.fp.ts (< 150 lines | AEG-042, AEG-046)

export interface DiskSimStatusInput {
  readonly deviceLinked?: boolean | null;
  readonly status?: string | null;
}

export interface DbSimStatusInput {
  readonly status?: string | null;
}

export type ThreeWayRecommendedAction =
  | 'NONE'
  | 'PROMOTE_READY'
  | 'RECONNECT_SOCKET'
  | 'RECONCILE_DISK_DB';

export interface ThreeWaySimTruthResult {
  readonly isTrulyReady: boolean;
  readonly driftReason: string | null;
  readonly recommendedAction: ThreeWayRecommendedAction;
}

export const LIVE_SOCKET_PROBE_TIMEOUT_MS = 3000;

/**
 * Pure FP 3-way truth evaluator: requires disk, DB, and live socket state
 * to align before reporting a SIM as truly READY.
 */
export function evaluateThreeWaySimTruth(
  diskStatus: DiskSimStatusInput | null | undefined,
  dbStatus: DbSimStatusInput | null | undefined,
  liveSocketState: string | null | undefined,
): ThreeWaySimTruthResult {
  const diskLinked = diskStatus?.deviceLinked === true;
  const dbReady = String(dbStatus?.status ?? '').toUpperCase() === 'READY';
  const socketConnected = String(liveSocketState ?? '').toUpperCase() === 'CONNECTED';

  if (diskLinked && dbReady && socketConnected) {
    return {
      isTrulyReady: true,
      driftReason: null,
      recommendedAction: 'NONE',
    };
  }

  const reasons: string[] = [];
  if (!diskLinked) reasons.push('disk.deviceLinked !== true');
  if (!dbReady) reasons.push(`db.status=${dbStatus?.status ?? 'MISSING'}`);
  if (!socketConnected) reasons.push(`socket=${liveSocketState ?? 'DISCONNECTED'}`);

  let recommendedAction: ThreeWayRecommendedAction = 'RECONCILE_DISK_DB';
  if (!socketConnected) {
    recommendedAction = 'RECONNECT_SOCKET';
  } else if (!diskLinked || !dbReady) {
    recommendedAction = 'PROMOTE_READY';
  }

  return {
    isTrulyReady: false,
    driftReason: reasons.join('; '),
    recommendedAction,
  };
}

/**
 * Non-blocking 3000ms timeout guard around client.getState().
 */
export async function probeLiveSocketStateWithTimeout(
  getStateFn: (() => Promise<string | null | undefined>) | null | undefined,
  timeoutMs: number = LIVE_SOCKET_PROBE_TIMEOUT_MS,
): Promise<string | null> {
  if (typeof getStateFn !== 'function') return null;

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race<string | null>([
      Promise.resolve()
        .then(() => getStateFn())
        .then((state) => (state ? String(state) : null))
        .catch(() => null),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
    return result;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
