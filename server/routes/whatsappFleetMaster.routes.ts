/**
 * whatsappFleetMaster.routes.ts — Master SIM immediate recovery endpoint.
 * POST /api/whatsapp/fleet/master/recover
 * AEG-042 (<350 lines) | AEG-043-P (masked identifiers) | AEG-046 (thin route delegation)
 */

import { Router, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from '../utils/logger.js';

const log = createLogger('whatsappFleetMaster');
import {
  CANONICAL_AUTH_ROOT_DIR,
  SOVEREIGN_MASTER_SIM_ID,
} from '../services/whatsapp/fleet/fleetRoles.constants.js';
import { resolveVaultKeyForSim } from '../services/whatsapp/recovery/vaultAliasResolver.fp.js';
import { lindaMultiSimPool } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { fleetTelemetryBroadcaster } from '../services/whatsapp/fleet/fleetTelemetryBroadcaster.service.js';
import { FleetMasterRecoveryService } from '../services/whatsapp/fleet/fleetMasterRecovery.service.js';
import { FleetSessionQuarantineService } from '../services/whatsapp/fleet/fleetSessionQuarantine.service.js';
import { maskPhoneLast4 } from '../services/whatsapp/fleet/fleetTelemetryPayload.fp.js';
import { buildFleetViewModel } from '../services/whatsapp/fleet/fleetViewModel.fp.js';
import { buildCurrentFleetEntries, resolveFleetSessionId } from './whatsappFleetControl.fp.js';
import { sessionVaultService } from '../services/whatsapp/recovery/sessionVault.service.js';
import { validateSessionDirIntegrity } from '../services/whatsapp/sessionRecovery.service.js';
import { fleetBootSemaphore } from '../services/whatsapp/fleetBootSemaphore.service.js';
import {
  classifyMasterRecoveryError,
  MASTER_RECOVERY_TIMEOUT_MS,
  withRecoveryTimeout,
} from '../services/whatsapp/masterRecoveryErrors.fp.js';

const router = Router();

const AUTH_ROOT = path.resolve(
  process.cwd(),
  process.env.WWEBJS_AUTH_ROOT || CANONICAL_AUTH_ROOT_DIR,
);

const quarantineService = new FleetSessionQuarantineService(AUTH_ROOT, {
  emitFleetUpdate: () => {
    fleetTelemetryBroadcaster.emitFleetHealth(buildCurrentFleetEntries(), true);
  },
});

const masterRecoveryService = new FleetMasterRecoveryService({
  masterSimId: SOVEREIGN_MASTER_SIM_ID,
  authRoot: AUTH_ROOT,
  quarantineService,
  restoreLatestSnapshot: async (simId: string) => {
    const canonicalId = resolveFleetSessionId(simId);
    const sessionDir = path.join(AUTH_ROOT, canonicalId);
    const integrity = validateSessionDirIntegrity(sessionDir);
    if (integrity.valid) {
      return false;
    }
    const backupsRoot = path.resolve(process.cwd(), '.wwebjs_auth_backups');
    const availableBackupKeys = fs.existsSync(backupsRoot)
      ? fs
          .readdirSync(backupsRoot, { withFileTypes: true })
          .filter((e) => e.isDirectory())
          .map((e) => e.name)
      : [];
    const fleetEntry = buildCurrentFleetEntries().find(
      (e) => e.simId === simId || (e as { role?: string }).role?.toUpperCase() === 'MASTER',
    );
    const aliasMatch = resolveVaultKeyForSim({
      simId,
      sessionId: canonicalId,
      phoneE164: (fleetEntry as { phoneNumber?: string } | undefined)?.phoneNumber,
      maskedMsisdn: (fleetEntry as { maskedPhone?: string } | undefined)?.maskedPhone,
      availableBackupKeys,
    });
    const vaultKey = aliasMatch.resolvedKey ?? canonicalId;
    const vault = sessionVaultService.getVaultStatus(vaultKey);
    const tiers = (['latest', 'previous', 'golden'] as const).filter((tier) =>
      tier === 'latest' ? vault.hasLatest : tier === 'previous' ? vault.hasPrevious : vault.hasGolden,
    );
    for (const tier of tiers) {
      try {
        await sessionVaultService.restoreSnapshot(vaultKey, sessionDir, tier);
        return true;
      } catch (err) {
        // Try next verified tier
        log.warn('Vault restoreSnapshot failed for tier, trying next', { vaultKey, tier, err });
      }
    }
    return false;
  },
  bootSim: async (simId: string) => {
    const pool = lindaMultiSimPool as unknown as {
      clearSimErrorCooldown: (id: string) => void;
      destroySimClient?: (id: string) => Promise<void>;
      reconnectSim?: (id: string) => Promise<{ status?: string }>;
      connectAccount?: (id: string) => Promise<{ status?: string; isConnected?: boolean }>;
    };
    try {
      await pool.destroySimClient?.(simId);
    } catch (err) {
      // Safe destroy
      log.warn('destroySimClient failed during master recovery', { simId, err });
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
    if (pool.connectAccount) {
      const launchRes = await fleetBootSemaphore.acquireAndLaunch(simId, () =>
        withRecoveryTimeout(pool.connectAccount!(simId), MASTER_RECOVERY_TIMEOUT_MS),
      );
      if (!launchRes.ok) return 'FAILED';
      const res = launchRes.value;
      if (res?.isConnected || res?.status === 'READY' || res?.status === 'CONNECTED') return 'READY';
      return 'NEEDS_PAIRING';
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
        simId: maskPhoneLast4(result.simId),
        snapshot,
        ...viewModel,
      },
    });
  } catch (err) {
    const masterEntry = buildCurrentFleetEntries().find(
      (e) => (e as { role?: string }).role?.toUpperCase() === 'MASTER',
    );
    const structured = classifyMasterRecoveryError(err, masterEntry?.simId ?? 'master');
    res.status(structured.httpStatus).json({
      ok: false,
      success: false,
      code: structured.code,
      message: structured.message,
      simId: structured.simId,
    });
  }
});

if (process.env.NODE_ENV !== 'test') {
  const bootTimer = setTimeout(() => {
    void withRecoveryTimeout(masterRecoveryService.recoverMaster(), MASTER_RECOVERY_TIMEOUT_MS)
      .then(() => {
        fleetTelemetryBroadcaster.emitFleetHealth(buildCurrentFleetEntries(), true);
      })
      .catch(() => {
        // Non-fatal on boot; manual recover endpoint remains available
      });
  }, 5000);
  bootTimer.unref?.();
}

export default router;
