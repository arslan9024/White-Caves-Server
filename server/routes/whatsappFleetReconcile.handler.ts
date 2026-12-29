// server/routes/whatsappFleetReconcile.handler.ts (< 350 lines | AEG-042)
import type { Request, Response } from 'express';
import { lindaMultiSimPool } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { promoteSimReadyState } from '../services/whatsapp/promoteSimReadyState.js';
import {
  evaluateThreeWaySimTruth,
  probeLiveSocketStateWithTimeout,
} from '../services/whatsapp/fleet/fleetTruthProbe.fp.js';

function getPoolClientStateProbe(sessionId: string): (() => Promise<string | null>) | null {
  const pool = lindaMultiSimPool as unknown as {
    getClient?: (id: string) => { getState: () => Promise<string | null> } | undefined;
  };
  const client = pool.getClient?.(sessionId);
  return client ? () => client.getState() : null;
}

export async function handleSyncStatus(req: Request, res: Response) {
  const rawPhoneDigits = String(req.params.phoneDigits ?? '').trim();
  if (!rawPhoneDigits) {
    return res.status(400).json({ success: false, code: 'INVALID_PHONE_DIGITS', error: 'phoneDigits is required' });
  }
  const result = await promoteSimReadyState(rawPhoneDigits);
  const liveState = await probeLiveSocketStateWithTimeout(getPoolClientStateProbe(result.phoneDigits));
  const threeWayTruth = evaluateThreeWaySimTruth(
    { deviceLinked: result.deviceLinked, status: result.status },
    { status: result.status },
    liveState,
  );
  return res.status(200).json({ success: true, data: { ...result, threeWayTruth } });
}

export async function handleReconcileSim(req: Request, res: Response) {
  const rawPhoneDigits = String(req.params.phoneDigits ?? '').trim();
  if (!rawPhoneDigits) {
    return res.status(400).json({ success: false, code: 'INVALID_PHONE_DIGITS', error: 'phoneDigits is required' });
  }
  const result = await promoteSimReadyState(rawPhoneDigits);
  let liveState = await probeLiveSocketStateWithTimeout(getPoolClientStateProbe(result.phoneDigits));
  if (liveState !== 'CONNECTED') {
    await lindaMultiSimPool.connectAccount(rawPhoneDigits).catch(() => undefined);
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      liveState = await probeLiveSocketStateWithTimeout(getPoolClientStateProbe(result.phoneDigits));
      if (liveState === 'CONNECTED') break;
      await new Promise((r) => setTimeout(r, 1_500));
    }
  }
  const threeWayTruth = evaluateThreeWaySimTruth(
    { deviceLinked: result.deviceLinked, status: result.status },
    { status: result.status },
    liveState,
  );
  return res.status(200).json({ success: true, data: { ...result, threeWayTruth } });
}
