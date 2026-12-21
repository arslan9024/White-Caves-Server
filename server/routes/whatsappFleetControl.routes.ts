/**
 * whatsappFleetControl.routes.ts — Manual operator controls for WhatsApp SIM Fleet.
 * AEG-042 (<350 lines) | AEG-043-P (masked identifiers)
 */

import { Router, type Request, type Response } from 'express';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../config/env.js';
import { evaluateThreeWaySimTruth, probeLiveSocketStateWithTimeout } from '../services/whatsapp/fleet/fleetTruthProbe.fp.js';
import { lindaMultiSimPool } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { loadPoolAccountsConfig } from '../services/whatsapp/lindaPoolAccountsConfig.js';
import { sessionVaultService } from '../services/whatsapp/recovery/sessionVault.service.js';
import { verifyAuthBackupSnapshot } from '../services/whatsapp/recovery/authBackupVerifier.fp.js';
import { simReconnectFlowService } from '../services/whatsapp/recovery/simReconnectFlow.service.js';
import { resolveCanonicalSessionId, SessionIdValidationError } from '../services/whatsapp/recovery/sessionIdCodec.fp.js';
import { fleetTelemetryBroadcaster } from '../services/whatsapp/fleet/fleetTelemetryBroadcaster.service.js';
import { fleetStateBroadcaster } from '../services/whatsapp/fleetStateBroadcaster.service.js';
import { fleetSimCrudService } from '../services/whatsapp/fleet/fleetSimCrud.service.js';
import { FleetReconnectQueueService } from '../services/whatsapp/fleet/fleetReconnectQueue.service.js';
import { buildFleetViewModel } from '../services/whatsapp/fleet/fleetViewModel.fp.js';
import { masterScheduleGuard } from '../services/whatsapp/masterScheduleGuard.service.js';
import { offHoursInboundQueueService } from '../services/whatsapp/offHoursInboundQueue.service.js';
import { isSimBlockedFromAutoReconnect } from '../services/whatsapp/fleet/fleetReviewGuard.fp.js';
import { maskPhoneLast4 } from '../services/whatsapp/fleet/fleetTelemetryPayload.fp.js';
import {
  buildCurrentFleetEntries,
  formatVaultVerifyResponse,
  inspectSessionDirIssues,
  inspectVaultGenerations,
  isUnderReviewControlTargetAsync,
  resolveControlMutationProtection,
  resolveFleetSessionId,
  sanitizePoolAccountAeg043p,
} from './whatsappFleetControl.fp.js';
import { purgeStaleChromiumLocks } from '../services/whatsapp/sessionRecovery.fp.js';
import { fleetBootSemaphore } from '../services/whatsapp/fleetBootSemaphore.service.js';
import whatsappFleetMasterRouter from './whatsappFleetMaster.routes.js';
import whatsappFleetSimsRouter from './whatsappFleetSims.routes.js';
import { createWhatsAppFleetRolesRouter } from './whatsappFleetRoles.routes.js';
import { createWhatsappFleetPairRouter } from './whatsappFleetPair.routes.js';
import { requireRole } from '../middleware/auth.js';
import { requireClassification } from '../middleware/classificationGuard.js';
import { defaultClassificationHeader } from '../middleware/defaultClassificationHeader.js';

const router = Router();
// AEG-044 & AEG-051: Emit INTERNAL header, enforce 401/403 RBAC, then verify classification clearance BEFORE all sub-routers
router.use(defaultClassificationHeader);
router.use(requireRole('owner', 'admin'));
router.use(requireClassification('INTERNAL'));
router.use('/master', whatsappFleetMasterRouter);
router.use('/sims', whatsappFleetSimsRouter);
// Mount Fleet Roles & Presets router BEFORE /:simId parameterized routes
router.use('/', createWhatsAppFleetRolesRouter());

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
router.get('/health', async (req: Request, res: Response) => {
  const entries = buildCurrentFleetEntries();
  const snapshot = fleetTelemetryBroadcaster.emitFleetHealth(entries, true);
  const masterEntry = entries.find((e) => e.simId === 'sim-0');
  let threeWayVerified = false;
  if (masterEntry) {
    const client = (lindaMultiSimPool as unknown as { getClient?: (id: string) => { getState: () => Promise<string | null> } | undefined }).getClient?.('session-master');
    const liveState = await probeLiveSocketStateWithTimeout(
      client ? () => client.getState() : null,
    );
    const truth = evaluateThreeWaySimTruth(
      { deviceLinked: masterEntry.status === 'READY', status: masterEntry.status },
      { status: masterEntry.status },
      liveState,
    );
    threeWayVerified = truth.isTrulyReady;
  }

  const userRole = String((req as Request & { user?: { role?: string } }).user?.role ?? '').toLowerCase();
  const isMdOrAdmin = ['owner', 'md', 'admin', 'super_admin', 'managing_director'].includes(userRole);
  const viewModel = buildFleetViewModel(entries);
  const poolAccounts = isMdOrAdmin ? loadPoolAccountsConfig() : [];
  const enrichSimPhone = <T extends { simId: string; maskedPhone?: string; isPrimaryMaster?: boolean }>(sim: T): T & { phoneNumber?: string } => {
    if (!isMdOrAdmin) return sim;
    const match = poolAccounts.find(
      (acc) =>
        acc.id === sim.simId ||
        maskPhoneLast4(acc.phoneNumber) === (sim.maskedPhone ?? sim.simId) ||
        (sim.isPrimaryMaster && acc.role === 'master'),
    );
    return match?.phoneNumber ? { ...sim, phoneNumber: match.phoneNumber } : sim;
  };

  res.status(200).json({
    success: true,
    data: {
      ...snapshot,
      ...viewModel,
      ...(Array.isArray(snapshot?.sims) ? { sims: snapshot.sims.map(enrichSimPhone) } : {}),
      threeWayVerified,
      masterSchedule: masterScheduleGuard.getScheduleStatusSnapshot(),
      queuedInboundReplies: offHoursInboundQueueService.getQueuedCount(),
    },
  });
});

/**
 * POST /api/whatsapp/fleet/:simId/cooldown/reset
 * Clears rate-limit / circuit-breaker cooldown timers for simId, resets failure counters,
 * emits an immediate fleet:health refresh, and returns 409 Conflict if UNDER_REVIEW (***6136).
 */
router.post('/:simId/cooldown/reset', async (req: Request, res: Response) => {
  const simId = String(req.params.simId ?? '').trim();
  if (!simId) {
    res.status(400).json({ success: false, error: 'simId is required' });
    return;
  }

  if (await isUnderReviewControlTargetAsync(simId)) {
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
  let vault = sessionVaultService.getVaultStatus(sessionId);
  let resolvedVaultSessionId = sessionId;
  if (!vault.hasLatest && !vault.hasPrevious && !vault.hasGolden) {
    const matched = loadPoolAccountsConfig().find(
      (a) => a.id === simId || a.sessionId === sessionId || maskPhoneLast4(a.phoneNumber) === simId,
    );
    const phoneDigits = matched?.phoneNumber ? matched.phoneNumber.replace(/\D/g, '') : '';
    if (phoneDigits) {
      const phoneSessionId = `session-${phoneDigits}`;
      const phoneVault = sessionVaultService.getVaultStatus(phoneSessionId);
      if (phoneVault.hasLatest || phoneVault.hasPrevious || phoneVault.hasGolden) {
        vault = phoneVault;
        resolvedVaultSessionId = phoneSessionId;
      }
    }
  }
  const backup = verifyAuthBackupSnapshot(resolvedVaultSessionId);

  const generationsAvailable = inspectVaultGenerations(vault);
  const issues = inspectSessionDirIssues(resolvedVaultSessionId, generationsAvailable, backup.exists);
  const latestVerifiedAt = vault.latest?.createdAt ?? vault.golden?.createdAt ?? null;

  res.status(200).json({
    success: true,
    data: formatVaultVerifyResponse(resolvedVaultSessionId, generationsAvailable, issues, latestVerifiedAt, backup.exists),
  });
});

/**
 * POST /api/whatsapp/fleet/:simId/reconnect
 * Cleans up hung Chromium/locks and restores valid LocalAuth/vault snapshots into READY
 * before falling back to PAIRING. Separates Resume Saved Session (forceNewPairing: false)
 * from Force Fresh QR (forceNewPairing: true).
 */
router.post('/:simId/reconnect', async (req: Request, res: Response) => {
  const rawSimId = String(req.params.simId ?? '').trim();
  if (!rawSimId) {
    res.status(400).json({ ok: false, success: false, code: 'INVALID_SESSION_ID', message: 'simId is required' });
    return;
  }

  let canonicalSessionId: string;
  try {
    canonicalSessionId = resolveCanonicalSessionId(rawSimId);
  } catch (err) {
    if (err instanceof SessionIdValidationError) {
      res.status(400).json({
        ok: false,
        success: false,
        code: 'INVALID_SESSION_ID',
        message: err.message,
      });
      return;
    }
    throw err;
  }

  if (
    (await isUnderReviewControlTargetAsync(rawSimId)) ||
    (await isUnderReviewControlTargetAsync(canonicalSessionId))
  ) {
    res.status(409).json({
      success: false,
      code: 'SIM_UNDER_REVIEW',
      error: `SIM ${maskPhoneLast4(canonicalSessionId)} is UNDER_REVIEW and locked`,
    });
    return;
  }

  const forceNewPairing = Boolean(req.body?.forceNewPairing);
  const result = await simReconnectFlowService.reconnectFromVault(canonicalSessionId, forceNewPairing);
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

  res.status(200).json({
    success: true,
    data: {
      simId: result.simId,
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
    data: result.data ? sanitizePoolAccountAeg043p(result.data) : undefined,
  });
});

/**
 * PATCH /api/whatsapp/fleet/:simId (and PUT alias)
 * Updates an existing SIM's phoneNumber, label, role, or pacingProfile.
 * Enforces UNDER_REVIEW (409) and sim-0 SOVEREIGN_MASTER_LOCKED (403) protection.
 */
const handleUpdateSim = async (req: Request, res: Response) => {
  const simId = String(req.params.simId ?? '').trim();
  if (!simId) {
    res.status(400).json({ success: false, error: 'simId is required' });
    return;
  }

  const guard = await resolveControlMutationProtection({
    simId,
    role: req.body?.role,
    phoneNumber: req.body?.phoneNumber,
    confirmPrimaryMasterChange: Boolean(req.body?.confirmPrimaryMasterChange),
  });
  if (!guard.ok) {
    res.status(guard.statusCode).json({
      success: false,
      code: guard.code,
      error: guard.error,
    });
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
    data: result.data ? sanitizePoolAccountAeg043p(result.data) : undefined,
    teardownPerformed: Boolean(result.teardownPerformed),
  });
};

router.patch('/:simId', handleUpdateSim);
router.put('/:simId', handleUpdateSim);

router.use('/', createWhatsappFleetPairRouter(fleetReconnectQueueService));

export default router;
