/**
 * whatsappFleetPair.routes.ts — Pairing and reconnect-all routes for WhatsApp SIM Fleet.
 * Extracted from whatsappFleetControl.routes.ts for AEG-042 (<350 lines).
 * AEG-043-P (masked identifiers)
 */

import path from 'node:path';
import { Router, type Request, type Response } from 'express';
import { loadPoolAccountsConfig } from '../services/whatsapp/lindaPoolAccountsConfig.js';
import { pairingHandshakeService } from '../services/whatsapp/pairingHandshake.service.js';
import { mapPairingError, validatePairingPayload } from '../services/whatsapp/pairingPayload.fp.js';
import {
  getCanonicalMasterDigits,
  resolveCanonicalSimId,
  toSessionDir,
} from '../services/whatsapp/sessionIdCodec.fp.js';
import { captureAtomicVaultSnapshot } from '../services/whatsapp/vaultArchive.fp.js';
import { getSocketServer } from '../services/socketServer.js';
import { fleetTelemetryBroadcaster } from '../services/whatsapp/fleet/fleetTelemetryBroadcaster.service.js';
import type { FleetReconnectQueueService } from '../services/whatsapp/fleet/fleetReconnectQueue.service.js';
import { FleetPairingService } from '../services/whatsapp/fleet/fleetPairing.service.js';
import { buildFleetViewModel } from '../services/whatsapp/fleet/fleetViewModel.fp.js';
import { fleetBootSemaphore } from '../services/whatsapp/fleetBootSemaphore.service.js';
import { lindaMultiSimPool } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { maskPhoneLast4 } from '../services/whatsapp/fleet/fleetTelemetryPayload.fp.js';
import { buildCurrentFleetEntries } from './whatsappFleetControl.fp.js';

const fleetPairingService = new FleetPairingService();

export function createWhatsappFleetPairRouter(
  fleetReconnectQueueService: FleetReconnectQueueService,
): Router {
  const router = Router();

const handleFleetPairOrReconnect = async (req: Request, res: Response): Promise<void> => {
  const rawSimId = String(req.params.simId ?? '').trim();
  const fleetIds = loadPoolAccountsConfig().map((a) => `session-${a.phoneNumber.replace(/\D/g, '')}`);
  const resolved = resolveCanonicalSimId(rawSimId, fleetIds);
  if (rawSimId.includes('***') && !resolved) {
    res.status(400).json({
      success: false,
      error: 'Unresolvable masked SIM identifier',
      code: 'INVALID_MASKED_SIM_ID',
    });
    return;
  }
  const masterDigits = getCanonicalMasterDigits();
  const simId = resolved ?? rawSimId;
  const rawBodyPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  const resolvedPhone =
    rawBodyPhone ||
    (simId === `session-${masterDigits}` || simId === 'session-master' || simId.endsWith('0056')
      ? masterDigits
      : undefined);

  const validation = validatePairingPayload({
    simId,
    phone: resolvedPhone,
    method: typeof req.body?.method === 'string' ? req.body.method : 'code',
    forceFreshPair: Boolean(req.body?.forceFreshPair),
  });

  if (!validation.ok) {
    res.status(validation.error.status).json({
      success: false,
      error: validation.error.message,
      code: validation.error.code,
    });
    return;
  }

  const { digits, method, forceFreshPair } = validation.value;
  try {
    const io = getSocketServer()?.getIO();
    const pairingResult = await fleetPairingService.requestPairing(simId, async () => {
      const handshake = await pairingHandshakeService.startHandshake({
        simId,
        digits,
        method,
        forceFreshPair,
        emitSocket: (event, payload) => {
          (io as unknown as { emit?: (ev: string, data: unknown) => void })?.emit?.(event, payload);
        },
        onPairedReady: async (pairedSimId) => {
          const canonicalId = resolveCanonicalSimId(pairedSimId, fleetIds, masterDigits) ?? pairedSimId;
          lindaMultiSimPool.clearSimErrorCooldown(canonicalId);
          await fleetBootSemaphore.acquireAndLaunch(canonicalId, () =>
            lindaMultiSimPool.connectAccount(canonicalId),
          );
          try {
            const authRoot = path.resolve(process.cwd(), process.env.LINDA_SESSIONS_PATH || '.wwebjs_auth');
            const vaultRoot = path.resolve(process.cwd(), process.env.LINDA_VAULT_PATH || '.linda-vault');
            const sourceDir = toSessionDir(authRoot, canonicalId);
            const vaultDir = path.join(vaultRoot, path.basename(sourceDir));
            captureAtomicVaultSnapshot(sourceDir, vaultDir);
          } catch {
            // Non-fatal: vault snapshot failure must not block READY promotion
          }
          (io as unknown as { emit?: (ev: string, data: unknown) => void })?.emit?.(
            'whatsapp:fleet:update',
            {
              sessionId: maskPhoneLast4(canonicalId),
              state: 'READY',
              timestamp: new Date().toISOString(),
            },
          );
          fleetTelemetryBroadcaster.emitFleetHealth(buildCurrentFleetEntries(), true);
        },
      });
      return handshake.code ?? null;
    });

    if (!pairingResult.accepted) {
      res.status(pairingResult.statusCode).json({
        success: false,
        error: `Pairing cooldown active. Retry after ${pairingResult.retryAfterSec}s`,
        code: 'PAIRING_COOLDOWN',
        retryAfterSeconds: pairingResult.retryAfterSec,
      });
      return;
    }

    const entries = buildCurrentFleetEntries();
    const viewModel = buildFleetViewModel(entries);
    res.status(200).json({
      success: true,
      simId: maskPhoneLast4(simId),
      code: pairingResult.pairingCode,
      data: { ...pairingResult, ...viewModel },
    });
  } catch (err) {
    const mapped = mapPairingError(err);
    res.status(mapped.status).json({
      success: false,
      error: mapped.message,
      code: mapped.code,
      retryAfterSeconds: mapped.retryAfterSeconds,
    });
  }
};

router.post('/:simId/pair', handleFleetPairOrReconnect);
router.post('/reconnect-all', async (_req: Request, res: Response) => {
  const queueResult = await fleetReconnectQueueService.reconnectAllDisconnected();
  const entries = buildCurrentFleetEntries();
  const snapshot = fleetTelemetryBroadcaster.emitFleetHealth(entries, true);
  const viewModel = buildFleetViewModel(entries);
  res.status(200).json({
    success: true,
    data: {
      queuedCount: queueResult.processed.length,
      processed: queueResult.processed,
      skipped: queueResult.skipped,
      snapshot,
      ...viewModel,
    },
  });
});

  return router;
}
