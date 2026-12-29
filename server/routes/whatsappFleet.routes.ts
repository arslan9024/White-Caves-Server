/**
 * whatsappFleet.routes.ts — Non-blocking HTTP 202 Master/SIM recovery & Force Unlink routes.
 * AEG-042 (<350 lines) | AEG-043-P (Masked telemetry)
 */

import fs from 'node:fs';
import path from 'node:path';
import { Router, type Request, type Response } from 'express';
import { getSocketServer } from '../services/socketServer.js';
import { resolveSessionRoots } from '../services/whatsapp/sessionPaths.service.js';
import { cleanStaleChromiumLocks } from '../services/whatsapp/chromiumLockHygiene.service.js';
import { resolveFleetSessionTarget } from '../services/whatsapp/fleet/fleetSessionTarget.fp.js';
import { clearPairingCooldown, evaluatePairingGate } from '../services/whatsapp/pairingCooldown.fp.js';
import { maskSessionIdForLog, normalizePhoneDigits } from '../services/whatsapp/sessionIdCodec.fp.js';
import { lindaMultiSimPool } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { createLogger } from '../utils/logger.js';

const log = createLogger('whatsappFleetRoutes');
export const whatsappFleetRouter = Router();

function emitStage(
  sessionId: string,
  phoneDigits: string,
  stage: string,
  progress: number,
  extra?: Record<string, unknown>,
): void {
  try {
    getSocketServer()?.getIO()?.emit?.('whatsapp:session:stage', {
      sessionId,
      phoneDigits,
      maskedPhone: maskSessionIdForLog(sessionId),
      stage,
      progress,
      lastHeartbeatAt: new Date().toISOString(),
      ...extra,
    });
  } catch {
    // Socket server optional in unit tests
  }
}

async function runAsyncRecovery(diskSessionId: string, accountKey: string, phoneDigits: string): Promise<void> {
  const { sessionRoot } = resolveSessionRoots();
  emitStage(diskSessionId, phoneDigits, 'RECOVERING', 10);
  await cleanStaleChromiumLocks(sessionRoot, diskSessionId);
  emitStage(diskSessionId, phoneDigits, 'LOCK_HYGIENE_COMPLETE', 35);
  emitStage(diskSessionId, phoneDigits, 'LAUNCHING_BROWSER', 70);

  try {
    await lindaMultiSimPool.reconnectSim(accountKey);
    emitStage(diskSessionId, phoneDigits, 'READY', 100);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    log.warn('Async recovery transitioned to NEEDS_PAIRING', {
      sessionId: maskSessionIdForLog(diskSessionId),
      error: msg,
    });
    emitStage(diskSessionId, phoneDigits, 'NEEDS_PAIRING', 100, { errorDetail: msg });
  }
}

/**
 * POST /api/whatsapp/fleet/master/recover
 * Non-blocking HTTP 202 Accepted for Master SIM recovery.
 */
whatsappFleetRouter.post('/master/recover', (_req: Request, res: Response) => {
  const target = resolveFleetSessionTarget('master');
  void runAsyncRecovery(target.diskSessionId, target.accountKey, target.phoneDigits);
  res.status(202).json({
    ok: true,
    status: 'RECOVERING',
    phoneDigits: target.phoneDigits,
    sessionId: target.diskSessionId,
    maskedId: target.maskedId,
    accountKey: target.accountKey,
    progress: 10,
  });
});

/**
 * POST /api/whatsapp/fleet/:phoneDigits/recover
 * Non-blocking HTTP 202 Accepted for dynamic SIM recovery.
 */
whatsappFleetRouter.post('/:phoneDigits/recover', (req: Request, res: Response) => {
  const target = resolveFleetSessionTarget(String(req.params.phoneDigits ?? ''));
  void runAsyncRecovery(target.diskSessionId, target.accountKey, target.phoneDigits);
  res.status(202).json({
    ok: true,
    status: 'RECOVERING',
    phoneDigits: target.phoneDigits,
    sessionId: target.diskSessionId,
    maskedId: target.maskedId,
    accountKey: target.accountKey,
    progress: 10,
  });
});

/**
 * POST /api/whatsapp/fleet/:phoneDigits/force-unlink
 * Rotates a backup of the active LocalAuth directory, wipes it, clears expired 429 locks,
 * and immediately requests an 8-digit pairing code.
 */
whatsappFleetRouter.post('/:phoneDigits/force-unlink', async (req: Request, res: Response) => {
  const target = resolveFleetSessionTarget(String(req.params.phoneDigits ?? ''));
  const { sessionRoot, backupRoot } = resolveSessionRoots();
  const activeDir = path.join(sessionRoot, target.diskSessionId);

  await cleanStaleChromiumLocks(sessionRoot, target.diskSessionId);

  if (fs.existsSync(activeDir)) {
    const backupDir = path.join(backupRoot, `${target.diskSessionId}-${Date.now()}.unlinked`);
    fs.mkdirSync(backupRoot, { recursive: true });
    fs.renameSync(activeDir, backupDir);
    log.info('Rotated LocalAuth backup before force-unlink', { phoneDigits: target.maskedId });
  }

  const gate = evaluatePairingGate(target.phoneDigits || normalizePhoneDigits(target.diskSessionId) || target.diskSessionId);
  if (gate.allowed) {
    clearPairingCooldown(target.phoneDigits || target.diskSessionId);
  }

  emitStage(target.diskSessionId, target.phoneDigits, 'NEEDS_PAIRING', 100);
  const pairingResult = await lindaMultiSimPool.reconnectSim(target.accountKey);

  res.status(200).json({
    ok: true,
    status: 'NEEDS_PAIRING',
    phoneDigits: target.phoneDigits,
    sessionId: target.diskSessionId,
    maskedId: target.maskedId,
    accountKey: target.accountKey,
    pairingResult,
  });
});
