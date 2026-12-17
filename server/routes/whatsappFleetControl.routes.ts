/**
 * whatsappFleetControl.routes.ts — Manual operator controls for WhatsApp SIM Fleet.
 * AEG-042 (<350 lines) | AEG-043-P (masked identifiers)
 */

import { Router, type Request, type Response } from 'express';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../config/env.js';
import { lindaMultiSimPool } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { loadPoolAccountsConfig } from '../services/whatsapp/lindaPoolAccountsConfig.js';
import { sessionVaultService } from '../services/whatsapp/recovery/sessionVault.service.js';
import { verifyAuthBackupSnapshot } from '../services/whatsapp/recovery/authBackupVerifier.fp.js';
import { simReconnectFlowService } from '../services/whatsapp/recovery/simReconnectFlow.service.js';
import { pairingHandshakeService } from '../services/whatsapp/pairingHandshake.service.js';
import { mapPairingError, validatePairingPayload } from '../services/whatsapp/pairingPayload.fp.js';
import { resolveCanonicalSimId } from '../services/whatsapp/sessionIdCodec.fp.js';
import { getSocketServer } from '../services/socketServer.js';
import { fleetTelemetryBroadcaster } from '../services/whatsapp/fleet/fleetTelemetryBroadcaster.service.js';
import { fleetStateBroadcaster } from '../services/whatsapp/fleetStateBroadcaster.service.js';
import { fleetSimCrudService } from '../services/whatsapp/fleet/fleetSimCrud.service.js';
import { FleetReconnectQueueService } from '../services/whatsapp/fleet/fleetReconnectQueue.service.js';
import { FleetPairingService } from '../services/whatsapp/fleet/fleetPairing.service.js';
import { buildFleetViewModel } from '../services/whatsapp/fleet/fleetViewModel.fp.js';
import { masterScheduleGuard } from '../services/whatsapp/masterScheduleGuard.service.js';
import { isSimBlockedFromAutoReconnect } from '../services/whatsapp/fleet/fleetReviewGuard.fp.js';
import {
  isSimUnderReview,
  maskPhoneLast4,
} from '../services/whatsapp/fleet/fleetTelemetryPayload.fp.js';
import {
  buildCurrentFleetEntries,
  formatVaultVerifyResponse,
  inspectSessionDirIssues,
  inspectVaultGenerations,
  resolveFleetSessionId,
} from './whatsappFleetControl.fp.js';
import { purgeStaleChromiumLocks } from '../services/whatsapp/sessionRecovery.fp.js';
import { fleetBootSemaphore } from '../services/whatsapp/fleetBootSemaphore.service.js';
import whatsappFleetMasterRouter from './whatsappFleetMaster.routes.js';
import whatsappFleetSimsRouter from './whatsappFleetSims.routes.js';
const router = Router();
router.use('/master', whatsappFleetMasterRouter);
router.use('/sims', whatsappFleetSimsRouter);

const fleetPairingService = new FleetPairingService();

const fleetReconnectQueueService = new FleetReconnectQueueService({
  getFleetSims: async () =>
    buildCurrentFleetEntries().map((entry) => ({
      simId: entry.simId,
      status: isSimBlockedFromAutoReconnect({ simId: entry.simId, status: entry.status })
        ? 'UNDER_REVIEW'
        : (entry.status as 'READY' | 'SYNCING' | 'NEEDS_PAIRING' | 'UNDER_REVIEW' | 'RECOVERING' | 'DISCONNECTED'),
    })),
  recoverSim: async (simId: string) => {
    const matched = loadPoolAccountsConfig().find((a) => maskPhoneLast4(a.phoneNumber) === simId);
    const phoneOrId = matched?.phoneNumber ?? simId;
    purgeStaleChromiumLocks(path.resolve(LINDA_SESSIONS_PATH, matched?.sessionId || resolveFleetSessionId(phoneOrId)));
    lindaMultiSimPool.clearSimErrorCooldown(phoneOrId);
    await fleetBootSemaphore.acquireAndLaunch(phoneOrId, () => lindaMultiSimPool.connectAccount(phoneOrId));
    const updated = buildCurrentFleetEntries().find((e) => e.simId === simId);
    return (updated?.status ?? 'DISCONNECTED') as 'READY' | 'SYNCING' | 'NEEDS_PAIRING' | 'UNDER_REVIEW' | 'RECOVERING' | 'DISCONNECTED';
  },
  emitFleetUpdate: () => { fleetTelemetryBroadcaster.emitFleetHealth(buildCurrentFleetEntries(), true); },
});

/**
 * GET /api/whatsapp/fleet/snapshot
 * Returns the canonical, deduplicated, master-first FleetSnapshotDTO with monotonic seq.
 */
router.get('/snapshot', (_req: Request, res: Response) => {
  const snapshot = fleetStateBroadcaster.getSnapshot();
  res.status(200).json({ success: true, data: snapshot });
});

/**
 * GET /api/whatsapp/fleet/health
 * Returns the latest masked fleet health snapshot & authoritative fleetViewModel.
 */
router.get('/health', (_req: Request, res: Response) => {
  const entries = buildCurrentFleetEntries();
  const snapshot = fleetTelemetryBroadcaster.emitFleetHealth(entries, true);
  res.status(200).json({ success: true, data: { ...snapshot, ...buildFleetViewModel(entries), masterSchedule: masterScheduleGuard.getScheduleStatusSnapshot() } });
});

/**
 * POST /api/whatsapp/fleet/:simId/cooldown/reset
 * Clears rate-limit / circuit-breaker cooldown timers for simId, resets failure counters,
 * emits an immediate fleet:health refresh, and returns 409 Conflict if UNDER_REVIEW (***6136).
 */
router.post('/:simId/cooldown/reset', (req: Request, res: Response) => {
  const simId = String(req.params.simId ?? '').trim();
  if (!simId) {
    res.status(400).json({ success: false, error: 'simId is required' });
    return;
  }

  if (isSimUnderReview(simId)) {
    res.status(409).json({
      success: false,
      code: 'SIM_UNDER_REVIEW',
      error: `SIM ${maskPhoneLast4(simId)} is UNDER_REVIEW and locked`,
    });
    return;
  }

  lindaMultiSimPool.clearSimErrorCooldown(simId);
  const entries = buildCurrentFleetEntries();
  const snapshot = fleetTelemetryBroadcaster.emitFleetHealth(entries, true);
  res.status(200).json({
    success: true,
    data: {
      simId: maskPhoneLast4(simId),
      cooldownCleared: true,
      snapshot,
    },
  });
});

/**
 * POST /api/whatsapp/fleet/:simId/vault/verify
 * Inspects the 3-generation .wwebjs_auth vault archive for simId without mutating active sessions.
 */
router.post('/:simId/vault/verify', (req: Request, res: Response) => {
  const simId = String(req.params.simId ?? '').trim();
  if (!simId) {
    res.status(400).json({ success: false, error: 'simId is required' });
    return;
  }

  const sessionId = resolveFleetSessionId(simId);
  const vault = sessionVaultService.getVaultStatus(sessionId);
  const backup = verifyAuthBackupSnapshot(sessionId);

  const generationsAvailable = inspectVaultGenerations(vault);
  const issues = inspectSessionDirIssues(sessionId, generationsAvailable, backup.exists);
  const latestVerifiedAt = vault.latest?.createdAt ?? vault.golden?.createdAt ?? null;

  res.status(200).json({
    success: true,
    data: formatVaultVerifyResponse(sessionId, generationsAvailable, issues, latestVerifiedAt, backup.exists),
  });
});

/**
 * POST /api/whatsapp/fleet/:simId/reconnect
 * Cleans up hung Chromium/locks and restores valid LocalAuth/vault snapshots into READY
 * before falling back to PAIRING. Separates Resume Saved Session (forceNewPairing: false)
 * from Force Fresh QR (forceNewPairing: true).
 */
router.post('/:simId/reconnect', async (req: Request, res: Response) => {
  const simId = String(req.params.simId ?? '').trim();
  if (!simId) {
    res.status(400).json({ success: false, error: 'simId is required' });
    return;
  }

  if (isSimUnderReview(simId)) {
    res.status(409).json({
      success: false,
      code: 'SIM_UNDER_REVIEW',
      error: `SIM ${maskPhoneLast4(simId)} is UNDER_REVIEW and locked`,
    });
    return;
  }

  const forceNewPairing = Boolean(req.body?.forceNewPairing);
  const result = await simReconnectFlowService.reconnectFromVault(simId, forceNewPairing);
  const entries = buildCurrentFleetEntries();
  const snapshot = fleetTelemetryBroadcaster.emitFleetHealth(entries, true);

  if (result.mode === 'RESUME_SAVED_SESSION') {
    res.status(200).json({
      success: true,
      data: {
        ...result,
        orphanedDeviceWarning: null,
        snapshot,
      },
    });
    return;
  }

  // 3. Fallback to PAIRING (or explicit Force Fresh QR)
  res.status(200).json({
    success: true,
    data: {
      simId: maskPhoneLast4(simId),
      mode: forceNewPairing ? 'FORCE_FRESH_QR' : 'FALLBACK_PAIRING',
      status: 'PAIRING',
      locksCleaned: result.locksCleaned,
      restoredFromVault: false,
      orphanedDeviceWarning:
        'Session desynced or fresh QR requested. Please log out any orphaned Linked Devices on your phone WhatsApp app before scanning.',
    },
  });
});

/**
 * POST /api/whatsapp/fleet
 * Adds a new fleet SIM slot with E.164 validation, duplicate check, and immediate persistence.
 */
router.post('/', (req: Request, res: Response) => {
  const result = fleetSimCrudService.addSim({
    phoneNumber: String(req.body?.phoneNumber ?? ''),
    label: req.body?.label !== undefined ? String(req.body.label) : undefined,
    role: req.body?.role,
    pacingProfile: req.body?.pacingProfile,
  });

  if (!result.ok) {
    res.status(result.statusCode).json({
      success: false,
      code: result.code,
      error: result.error,
    });
    return;
  }

  res.status(201).json({
    success: true,
    data: result.data,
  });
});

/**
 * PATCH /api/whatsapp/fleet/:simId (and PUT alias)
 * Updates an existing SIM's phoneNumber, label, role, or pacingProfile.
 * Automatically tears down any active/stuck PAIRING or READY session when phoneNumber changes.
 */
const handleUpdateSim = async (req: Request, res: Response) => {
  const simId = String(req.params.simId ?? '').trim();
  if (!simId) {
    res.status(400).json({ success: false, error: 'simId is required' });
    return;
  }

  const result = await fleetSimCrudService.updateSim(simId, {
    phoneNumber: req.body?.phoneNumber !== undefined ? String(req.body.phoneNumber) : undefined,
    label: req.body?.label !== undefined ? String(req.body.label) : undefined,
    role: req.body?.role,
    pacingProfile: req.body?.pacingProfile,
    confirmPrimaryMasterChange: Boolean(req.body?.confirmPrimaryMasterChange),
  });

  if (!result.ok) {
    res.status(result.statusCode).json({
      success: false,
      code: result.code,
      error: result.error,
    });
    return;
  }

  res.status(200).json({
    success: true,
    data: result.data,
    teardownPerformed: Boolean(result.teardownPerformed),
  });
};

router.patch('/:simId', handleUpdateSim);
router.put('/:simId', handleUpdateSim);

/**
 * POST /api/whatsapp/fleet/:simId/reconnect and POST /api/whatsapp/fleet/:simId/pair
 * Teardown-first handshake: initializes LocalAuth client, waits for qr-ready barrier,
 * returns { simId, status, method, code, qr, expiresAt } directly and emits via Socket.io.
 */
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
  const simId =
    rawSimId === '***0056' || rawSimId === 'master' ? 'session-master' : (resolved ?? rawSimId);
  const rawBodyPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  const resolvedPhone =
    rawBodyPhone ||
    (simId === 'session-master' || simId.endsWith('0056')
      ? (process.env.WHATSAPP_MASTER_PHONE || process.env.LINDA_MASTER_PHONE || '971505760056')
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

export default router;
