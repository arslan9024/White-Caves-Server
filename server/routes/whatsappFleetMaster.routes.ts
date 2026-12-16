/**
 * whatsappFleetMaster.routes.ts — Master SIM immediate recovery endpoint.
 * POST /api/whatsapp/fleet/master/recover
 * AEG-042 (<350 lines) | AEG-043-P (masked identifiers)
 */

import { Router, type Request, type Response } from 'express';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../config/env.js';
import { lindaMultiSimPool } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { fleetTelemetryBroadcaster } from '../services/whatsapp/fleet/fleetTelemetryBroadcaster.service.js';
import { FleetAutoHealWatchdog } from '../services/whatsapp/FleetAutoHealWatchdog.js';
import { buildCurrentFleetEntries } from './whatsappFleetControl.fp.js';
import { cleanStaleChromiumLocks } from '../services/whatsapp/fleetLockHygiene.fp.js';
import {
  classifyMasterRecoveryError,
  MASTER_RECOVERY_TIMEOUT_MS,
  withRecoveryTimeout,
} from '../services/whatsapp/masterRecoveryErrors.fp.js';

const router = Router();

const backupsRoot = path.resolve(process.cwd(), '.wwebjs_auth_backups');

export const fleetAutoHealWatchdog = new FleetAutoHealWatchdog({
  sessionsRoot: LINDA_SESSIONS_PATH,
  backupsRoot,
  getFleetEntries: () =>
    buildCurrentFleetEntries().map((e) => ({
      simId: e.simId,
      role: (e as { role?: string }).role,
      tier: (e as { tier?: string }).tier,
      status: e.status,
      pairingCode: (e as { pairingCode?: string | null }).pairingCode ?? null,
    })),
  reconnectSim: async (simId: string) => {
    const pool = lindaMultiSimPool as unknown as {
      clearSimErrorCooldown: (id: string) => void;
      destroySimClient?: (id: string) => Promise<void>;
      reconnectSim?: (id: string) => Promise<{ status?: string; pairingCode?: string | null }>;
    };
    try {
      await pool.destroySimClient?.(simId);
    } catch {
      // Safe destroy
    }
    cleanStaleChromiumLocks(LINDA_SESSIONS_PATH, simId);
    pool.clearSimErrorCooldown(simId);

    if (pool.reconnectSim) {
      const res = await withRecoveryTimeout(pool.reconnectSim(simId), MASTER_RECOVERY_TIMEOUT_MS);
      cleanStaleChromiumLocks(LINDA_SESSIONS_PATH, simId);
      const status = res?.status === 'AUTH_FAILURE' || res?.status === 'LOGGED_OUT' ? 'NEEDS_PAIRING' : (res?.status ?? 'DISCONNECTED');
      return {
        status,
        pairingCode: res?.pairingCode ?? null,
      };
    }

    const entries = buildCurrentFleetEntries();
    const match = entries.find((e) => e.simId === simId);
    return {
      status: match?.status ?? 'DISCONNECTED',
      pairingCode: (match as { pairingCode?: string | null } | undefined)?.pairingCode ?? null,
    };
  },
});

/**
 * POST /api/whatsapp/fleet/master/recover
 * Immediately recovers the primary Master SIM and returns live status or 8-digit pairing code.
 */
router.post('/recover', async (_req: Request, res: Response) => {
  try {
    const result = await withRecoveryTimeout(
      fleetAutoHealWatchdog.recoverMasterNow(),
      MASTER_RECOVERY_TIMEOUT_MS,
    );
    if (!result.found) {
      res.status(404).json({
        ok: false,
        success: false,
        code: 'MASTER_NOT_CONFIGURED',
        message: 'Primary Master SIM not configured',
        simId: '***0000',
      });
      return;
    }

    const snapshot = fleetTelemetryBroadcaster.emitFleetHealth(buildCurrentFleetEntries(), true);
    res.status(200).json({
      ok: true,
      success: true,
      data: {
        ...result,
        snapshot,
      },
    });
  } catch (err) {
    const masterEntry = buildCurrentFleetEntries().find(
      (e) => (e as { role?: string }).role?.toUpperCase() === 'MASTER',
    );
    const structured = classifyMasterRecoveryError(err, masterEntry?.simId ?? '0056');
    res.status(structured.httpStatus).json({
      ok: false,
      success: false,
      code: structured.code,
      message: structured.message,
      simId: structured.simId,
    });
  }
});

export default router;
