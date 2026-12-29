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
  SOVEREIGN_MASTER_DIGITS,
} from '../services/whatsapp/fleet/fleetRoles.constants.js';
import {
  isSovereignMasterPhone,
  normalizePhoneDigits,
} from '../services/whatsapp/fleet/fleetCanonicalIndex.fp.js';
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
  masterPhoneDigits: SOVEREIGN_MASTER_DIGITS,
  authRoot: AUTH_ROOT,
  quarantineService,
  restoreLatestSnapshot: async (sessionIdOrDigits: string) => {
    const canonicalId = resolveFleetSessionId(sessionIdOrDigits) || `session-${SOVEREIGN_MASTER_DIGITS}`;
    const digits = normalizePhoneDigits(sessionIdOrDigits) ?? SOVEREIGN_MASTER_DIGITS;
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
      (e) =>
        e.phoneDigits === digits ||
        isSovereignMasterPhone(e.phoneDigits) ||
        (e as { role?: string }).role?.toUpperCase() === 'MASTER',
    );
    const aliasMatch = resolveVaultKeyForSim({
      phoneDigits: digits,
      sessionId: canonicalId,
      maskedMsisdn: fleetEntry?.maskedPhone,
      availableBackupKeys,
    } as unknown as Parameters<typeof resolveVaultKeyForSim>[0]);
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
  bootSim: async (sessionIdOrDigits: string) => {
    const digits = normalizePhoneDigits(sessionIdOrDigits) ?? SOVEREIGN_MASTER_DIGITS;
    const pool = lindaMultiSimPool as unknown as {
      clearSimErrorCooldown: (id: string) => void;
      destroySimClient?: (id: string) => Promise<void>;
      reconnectSim?: (id: string) => Promise<{ status?: string }>;
      connectAccount?: (id: string) => Promise<{ status?: string; isConnected?: boolean }>;
    };
    try {
      await pool.destroySimClient?.(digits);
    } catch (err) {
      // Safe destroy
      log.warn('destroySimClient failed during master recovery', {
        phoneDigits: maskPhoneLast4(digits),
        err,
      });
    }
    pool.clearSimErrorCooldown(digits);
    if (pool.reconnectSim) {
      const launchRes = await fleetBootSemaphore.acquireAndLaunch(digits, () =>
        withRecoveryTimeout(pool.reconnectSim!(digits), MASTER_RECOVERY_TIMEOUT_MS),
      );
      const res = launchRes.ok ? launchRes.value : undefined;
      if (res?.status === 'READY') return 'READY';
      if (res?.status === 'AUTH_FAILURE' || res?.status === 'LOGGED_OUT') return 'NEEDS_PAIRING';
      return 'FAILED';
    }
    if (pool.connectAccount) {
      const launchRes = await fleetBootSemaphore.acquireAndLaunch(digits, () =>
        withRecoveryTimeout(pool.connectAccount!(digits), MASTER_RECOVERY_TIMEOUT_MS),
      );
      if (!launchRes.ok) return 'FAILED';
      const res = launchRes.value;
      if (res?.isConnected || res?.status === 'READY' || res?.status === 'CONNECTED') return 'READY';
      return 'NEEDS_PAIRING';
    }
    const match = buildCurrentFleetEntries().find(
      (e) =>
        e.phoneDigits === digits ||
        isSovereignMasterPhone(e.phoneDigits) ||
        (e as { role?: string }).role?.toUpperCase() === 'MASTER',
    );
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
        phoneDigits: result.phoneDigits,
        maskedPhone: maskPhoneLast4(result.phoneDigits),
        snapshot,
        ...viewModel,
      },
    });
  } catch (err) {
    const masterEntry = buildCurrentFleetEntries().find(
      (e) => isSovereignMasterPhone(e.phoneDigits) || (e as { role?: string }).role?.toUpperCase() === 'MASTER',
    );
    const targetDigits = masterEntry?.phoneDigits ?? SOVEREIGN_MASTER_DIGITS;
    const structured = classifyMasterRecoveryError(err, targetDigits);
    res.status(structured.httpStatus).json({
      ok: false,
      success: false,
      code: structured.code,
      message: structured.message,
      phoneDigits: targetDigits,
      maskedPhone: maskPhoneLast4(targetDigits),
    });
  }
});

export default router;
