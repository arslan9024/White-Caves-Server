/**
 * whatsappFleetMaster.routes.ts — Master SIM immediate recovery endpoint.
 * POST /api/whatsapp/fleet/master/recover
 * AEG-042 (<350 lines) | AEG-043-P (masked identifiers) | AEG-046 (thin route delegation)
 */

import { Router, type Request, type Response } from 'express';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../config/env.js';
import { lindaMultiSimPool } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { fleetTelemetryBroadcaster } from '../services/whatsapp/fleet/fleetTelemetryBroadcaster.service.js';
import { FleetMasterRecoveryService } from '../services/whatsapp/fleet/fleetMasterRecovery.service.js';
import { FleetSessionQuarantineService } from '../services/whatsapp/fleet/fleetSessionQuarantine.service.js';
import { buildFleetViewModel } from '../services/whatsapp/fleet/fleetViewModel.fp.js';
import { buildCurrentFleetEntries } from './whatsappFleetControl.fp.js';
import { sessionVaultService } from '../services/whatsapp/recovery/sessionVault.service.js';
import { fleetBootSemaphore } from '../services/whatsapp/fleetBootSemaphore.service.js';
import {
  classifyMasterRecoveryError,
  MASTER_RECOVERY_TIMEOUT_MS,
  withRecoveryTimeout,
} from '../services/whatsapp/masterRecoveryErrors.fp.js';

const router = Router();

const quarantineService = new FleetSessionQuarantineService(LINDA_SESSIONS_PATH, {
  emitFleetUpdate: () => {
    fleetTelemetryBroadcaster.emitFleetHealth(buildCurrentFleetEntries(), true);
  },
});

const masterRecoveryService = new FleetMasterRecoveryService({
  masterSimId: 'session-master',
  authRoot: LINDA_SESSIONS_PATH,
  quarantineService,
  restoreLatestSnapshot: async (simId: string) => {
    const vault = sessionVaultService.getVaultStatus(simId);
    return Boolean(vault.latest ?? vault.golden);
  },
  bootSim: async (simId: string) => {
    const pool = lindaMultiSimPool as unknown as {
      clearSimErrorCooldown: (id: string) => void;
      destroySimClient?: (id: string) => Promise<void>;
      reconnectSim?: (id: string) => Promise<{ status?: string }>;
    };
    try {
      await pool.destroySimClient?.(simId);
    } catch {
      // Safe destroy
    }
    pool.clearSimErrorCooldown(simId);
    if (pool.reconnectSim) {
      const launchRes = await fleetBootSemaphore.acquireAndLaunch(simId, () =>
        withRecoveryTimeout(pool.reconnectSim!(simId), MASTER_RECOVERY_TIMEOUT_MS),
      );
      const res = launchRes.ok ? launchRes.value : undefined;
      if (res?.status === 'READY') return 'READY';
      if (res?.status === 'AUTH_FAILURE' || res?.status === 'LOGGED_OUT') return 'NEEDS_PAIRING';
      return 'FAILED';
    }
    const match = buildCurrentFleetEntries().find((e) => e.simId === simId || (e as { role?: string }).role?.toUpperCase() === 'MASTER');
    return match?.status === 'READY' ? 'READY' : 'NEEDS_PAIRING';
  },
});

/**
 * POST /api/whatsapp/fleet/master/recover
 * Delegates directly to FleetMasterRecoveryService.recoverMaster() and returns the fleetViewModel.
 */
router.post('/recover', async (_req: Request, res: Response) => {
  try {
    const result = await withRecoveryTimeout(
      masterRecoveryService.recoverMaster(),
      MASTER_RECOVERY_TIMEOUT_MS,
    );
    const entries = buildCurrentFleetEntries();
    const snapshot = fleetTelemetryBroadcaster.emitFleetHealth(entries, true);
    const viewModel = buildFleetViewModel(entries);

    res.status(200).json({
      ok: true,
      success: true,
      data: {
        ...result,
        snapshot,
        ...viewModel,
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
