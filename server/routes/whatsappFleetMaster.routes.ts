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
    lindaMultiSimPool.clearSimErrorCooldown(simId);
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
  const result = await fleetAutoHealWatchdog.recoverMasterNow();
  if (!result.found) {
    res.status(404).json({ success: false, error: 'Primary Master SIM not configured' });
    return;
  }

  const snapshot = fleetTelemetryBroadcaster.emitFleetHealth(buildCurrentFleetEntries(), true);
  res.status(200).json({
    success: true,
    data: {
      ...result,
      snapshot,
    },
  });
});

export default router;
