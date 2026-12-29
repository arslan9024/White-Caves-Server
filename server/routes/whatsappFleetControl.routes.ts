/**
 * whatsappFleetControl.routes.ts — Manual operator controls for WhatsApp SIM Fleet.
 * AEG-042 (<350 lines) | AEG-043-P (masked identifiers)
 */

import { Router, type Request, type Response } from 'express';
import { db } from '../db.js';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../config/env.js';
import { evaluateThreeWaySimTruth, probeLiveSocketStateWithTimeout } from '../services/whatsapp/fleet/fleetTruthProbe.fp.js';
import { lindaMultiSimPool } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { loadPoolAccountsConfig } from '../services/whatsapp/lindaPoolAccountsConfig.js';
import { sessionVaultService } from '../services/whatsapp/recovery/sessionVault.service.js';
import { verifyAuthBackupSnapshot } from '../services/whatsapp/recovery/authBackupVerifier.service.js';
import { simReconnectFlowService } from '../services/whatsapp/recovery/simReconnectFlow.service.js';
import {
  getCanonicalMasterDigits,
  resolveCanonicalPhoneDigits,
  tryNormalizeSessionId,
} from '../services/whatsapp/sessionIdCodec.fp.js';
import {
  isSovereignMasterPhone,
  normalizePhoneDigits,
} from '../services/whatsapp/fleet/fleetCanonicalIndex.fp.js';
import { CANONICAL_PHONE_DIGITS_REGEX } from '../services/whatsapp/fleet/fleetRoles.constants.js';
import { fleetTelemetryBroadcaster } from '../services/whatsapp/fleet/fleetTelemetryBroadcaster.service.js';
import { fleetStateBroadcaster } from '../services/whatsapp/fleetStateBroadcaster.service.js';
import whatsappFleetCrudRouter from './whatsappFleetCrud.routes.js';
import { FleetReconnectQueueService } from '../services/whatsapp/fleet/fleetReconnectQueue.service.js';
import { buildFleetViewModel } from '../services/whatsapp/fleet/fleetViewModel.fp.js';
import { masterScheduleGuard } from '../services/whatsapp/masterScheduleGuard.service.js';
import { offHoursInboundQueueService } from '../services/whatsapp/offHoursInboundQueue.service.js';
import { isSimBlockedFromAutoReconnect } from '../services/whatsapp/fleet/fleetReviewGuard.fp.js';
import { fleetLifecycleTracker } from '../services/whatsapp/lifecycle/fleetLifecycle.js';
import { maskPhoneLast4 } from '../services/whatsapp/fleet/fleetTelemetryPayload.fp.js';
import {
  buildCurrentFleetEntries,
  formatVaultVerifyResponse,
  inspectSessionDirIssues,
  inspectVaultGenerations,
  isUnderReviewControlTargetAsync,
  resolveFleetSessionId,
} from './whatsappFleetControl.fp.js';
import { purgeStaleChromiumLocks } from '../services/whatsapp/sessionRecovery.service.js';
import { fleetBootSemaphore } from '../services/whatsapp/fleetBootSemaphore.service.js';
import { simRateLimitStoreService } from '../services/whatsapp/guards/simRateLimitStore.service.js';
import { fleetReconnectService } from '../services/whatsapp/reconnect/fleetReconnect.service.js';
import { unifiedSessionVaultService } from '../services/whatsapp/vault/sessionVault.service.js';
import whatsappFleetMasterRouter from './whatsappFleetMaster.routes.js';
import { whatsappFleetRouter } from './whatsappFleet.routes.js';
import whatsappFleetSimsRouter from './whatsappFleetSims.routes.js';
import { createWhatsAppFleetRolesRouter } from './whatsappFleetRoles.routes.js';
import { createWhatsappFleetPairRouter } from './whatsappFleetPair.routes.js';
import { requireRole } from '../middleware/auth.js';
import { requireClassification } from '../middleware/classificationGuard.js';
import { defaultClassificationHeader } from '../middleware/defaultClassificationHeader.js';
import { FLEET_MASTER_SESSION_ID } from '../services/whatsapp/fleet.constants.js';

const router = Router();
// AEG-044 & AEG-051: Emit INTERNAL header, enforce 401/403 RBAC, then verify classification clearance BEFORE all sub-routers
router.use(defaultClassificationHeader);
router.use(requireRole('owner', 'admin'));
router.use(requireClassification('INTERNAL'));
router.use('/', whatsappFleetRouter);
router.use('/master', whatsappFleetMasterRouter);
router.use('/sims', whatsappFleetSimsRouter);
// Mount Fleet Roles & Presets router BEFORE /:phoneDigits parameterized routes
router.use('/', createWhatsAppFleetRolesRouter());

function resolveControlPhoneDigits(rawInput: string): string | null {
  const fleetDigits = loadPoolAccountsConfig()
    .map((a) => normalizePhoneDigits(a.phoneNumber))
    .filter((d): d is string => Boolean(d));
  return resolveCanonicalPhoneDigits(rawInput, fleetDigits, getCanonicalMasterDigits());
}

const fleetReconnectQueueService = new FleetReconnectQueueService({
  getFleetSims: async () =>
    buildCurrentFleetEntries().map((entry) => ({
      phoneDigits: entry.phoneDigits,
      status: isSimBlockedFromAutoReconnect({ phoneDigits: entry.phoneDigits, status: entry.status })
        ? 'UNDER_REVIEW'
        : (entry.status as 'READY' | 'SYNCING' | 'NEEDS_PAIRING' | 'UNDER_REVIEW' | 'RECOVERING' | 'DISCONNECTED'),
    })),
  recoverSim: async (phoneDigits: string) => {
    const matched = loadPoolAccountsConfig().find(
      (a) => normalizePhoneDigits(a.phoneNumber) === phoneDigits || a.id === phoneDigits,
    );
    const phoneOrId = matched?.phoneNumber ?? phoneDigits;
    const targetSessionId = matched?.sessionId || resolveFleetSessionId(phoneOrId);
    if (!targetSessionId) return 'DISCONNECTED';
    purgeStaleChromiumLocks(path.resolve(LINDA_SESSIONS_PATH, targetSessionId));
    lindaMultiSimPool.clearSimErrorCooldown(phoneOrId);
    await fleetBootSemaphore.acquireAndLaunch(phoneOrId, () => lindaMultiSimPool.connectAccount(phoneOrId));
    const updated = buildCurrentFleetEntries().find((e) => e.phoneDigits === phoneDigits);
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
  try {
    const dbSessions = await db.whatsAppFleetSession.findMany({
      select: { phoneDigits: true, state: true },
    });
    const existingIds = new Set(entries.map((e) => e.phoneDigits));
    for (const row of dbSessions) {
      if (!row.phoneDigits || !CANONICAL_PHONE_DIGITS_REGEX.test(row.phoneDigits) || existingIds.has(row.phoneDigits)) continue;
      existingIds.add(row.phoneDigits);
      entries.push({
        phoneDigits: row.phoneDigits,
        maskedPhone: maskPhoneLast4(row.phoneDigits),
        status: row.state === 'READY' ? 'READY' : 'DISCONNECTED',
        cooldownUntil: null,
        dailyOutboundCount: 0,
        consecutiveErrors: 0,
        healthScore: 100,
        vault: { lastSnapshotAt: null, generationCount: 0, checksumValid: false },
      });
    }
  } catch {
    // Fallback to in-memory entries if DB is unavailable
  }
  const snapshot = fleetTelemetryBroadcaster.emitFleetHealth(entries, true);
  const masterEntry = entries.find((e) => isSovereignMasterPhone(e.phoneDigits));
  let threeWayVerified = false;
  if (masterEntry) {
    const client = (lindaMultiSimPool as unknown as { getClient?: (id: string) => { getState: () => Promise<string | null> } | undefined }).getClient?.(FLEET_MASTER_SESSION_ID);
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
  const enrichSimPhone = <T extends { phoneDigits: string; maskedPhone?: string; isPrimaryMaster?: boolean }>(sim: T): T & { phoneNumber?: string } => {
    if (!isMdOrAdmin) return sim;
    const match = poolAccounts.find(
      (acc) => normalizePhoneDigits(acc.phoneNumber) === sim.phoneDigits || (sim.isPrimaryMaster && acc.role === 'master'),
    );
    const normalizedPhone = match?.phoneNumber
      ? (match.phoneNumber.startsWith('+') ? match.phoneNumber : `+${match.phoneNumber}`)
      : undefined;
    return normalizedPhone ? { ...sim, phoneNumber: normalizedPhone } : sim;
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
      lifecycleStages: fleetLifecycleTracker.getFleetStageSummary(),
    },
  });
});

/**
 * POST /api/whatsapp/fleet/:phoneDigits/cooldown/reset
 * Clears rate-limit / circuit-breaker cooldown timers for phoneDigits, resets failure counters,
 * emits an immediate fleet:health refresh, and returns 409 Conflict if UNDER_REVIEW.
 */
router.post('/:phoneDigits/cooldown/reset', async (req: Request, res: Response) => {
  const rawPhoneDigits = String(req.params.phoneDigits ?? '').trim();
  const phoneDigits = rawPhoneDigits ? resolveControlPhoneDigits(rawPhoneDigits) : null;
  if (!phoneDigits) {
    res.status(400).json({ success: false, code: 'INVALID_PHONE_DIGITS', error: 'Valid phoneDigits is required' });
    return;
  }

  if (await isUnderReviewControlTargetAsync(phoneDigits)) {
    res.status(409).json({
      success: false,
      code: 'SIM_UNDER_REVIEW',
      error: `SIM ${maskPhoneLast4(phoneDigits)} is UNDER_REVIEW and locked`,
    });
    return;
  }

  lindaMultiSimPool.clearSimErrorCooldown(phoneDigits);
  simRateLimitStoreService.setCooldownUntil(phoneDigits, 0);
  const reconnectLocked = fleetReconnectService.hasActiveLock(phoneDigits);
  const vaultProbe = unifiedSessionVaultService.probeLiveWaWebAuth(phoneDigits);
  const entries = buildCurrentFleetEntries();
  const snapshot = fleetTelemetryBroadcaster.emitFleetHealth(entries, true);
  res.status(200).json({
    success: true,
    data: {
      phoneDigits,
      maskedPhone: maskPhoneLast4(phoneDigits),
      cooldownCleared: true,
      reconnectLocked,
      vaultAuthPresent: Boolean((vaultProbe as { hasCreds?: boolean; isAuthenticated?: boolean }).hasCreds ?? (vaultProbe as { isAuthenticated?: boolean }).isAuthenticated),
      snapshot,
    },
  });
});

/**
 * POST /api/whatsapp/fleet/:phoneDigits/vault/verify
 * Inspects the 3-generation .wwebjs_auth vault archive for phoneDigits without mutating active sessions.
 */
router.post('/:phoneDigits/vault/verify', (req: Request, res: Response) => {
  const rawPhoneDigits = String(req.params.phoneDigits ?? '').trim();
  const phoneDigits = rawPhoneDigits ? resolveControlPhoneDigits(rawPhoneDigits) : null;
  if (!phoneDigits) {
    res.status(400).json({ success: false, code: 'INVALID_PHONE_DIGITS', error: 'Valid phoneDigits is required' });
    return;
  }

  const sessionId = resolveFleetSessionId(phoneDigits);
  if (!sessionId) {
    res.status(400).json({ success: false, code: 'INVALID_PHONE_DIGITS', error: 'Valid phoneDigits is required' });
    return;
  }
  let vault = sessionVaultService.getVaultStatus(sessionId);
  let resolvedVaultSessionId = sessionId;
  if (!vault.hasLatest && !vault.hasPrevious && !vault.hasGolden) {
    const matched = loadPoolAccountsConfig().find(
      (a) =>
        a.id === phoneDigits ||
        normalizePhoneDigits(a.phoneNumber) === phoneDigits ||
        a.sessionId === sessionId,
    );
    const matchedDigits = matched?.phoneNumber ? normalizePhoneDigits(matched.phoneNumber) : phoneDigits;
    if (matchedDigits) {
      const phoneSessionId = `session-${matchedDigits}`;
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
    data: formatVaultVerifyResponse(phoneDigits, generationsAvailable, issues, latestVerifiedAt, backup.exists),
  });
});

/**
 * POST /api/whatsapp/fleet/:phoneDigits/reconnect
 * Cleans up hung Chromium/locks and restores valid LocalAuth/vault snapshots into READY
 * before falling back to PAIRING. Separates Resume Saved Session (forceNewPairing: false)
 * from Force Fresh QR (forceNewPairing: true).
 */
router.post('/:phoneDigits/reconnect', async (req: Request, res: Response) => {
  const rawPhoneDigits = String(req.params.phoneDigits ?? '').trim();
  if (!rawPhoneDigits) {
    res.status(400).json({ ok: false, success: false, code: 'INVALID_SESSION_ID', message: 'phoneDigits is required' });
    return;
  }

  const normalizedSession = tryNormalizeSessionId(rawPhoneDigits);
  if (!normalizedSession.ok) {
    res.status(400).json({
      ok: false,
      success: false,
      code: normalizedSession.code === 'DOUBLE_PREFIX_FORBIDDEN' ? 'DOUBLE_PREFIX_FORBIDDEN' : 'INVALID_SESSION_ID',
      message: normalizedSession.error,
    });
    return;
  }
  const canonicalSessionId = normalizedSession.sessionId;
  const phoneDigits = normalizePhoneDigits(canonicalSessionId) ?? rawPhoneDigits;

  if (
    (await isUnderReviewControlTargetAsync(rawPhoneDigits)) ||
    (await isUnderReviewControlTargetAsync(phoneDigits))
  ) {
    res.status(409).json({
      success: false,
      code: 'SIM_UNDER_REVIEW',
      error: `SIM ${maskPhoneLast4(phoneDigits)} is UNDER_REVIEW and locked`,
    });
    return;
  }

  const forceNewPairing = Boolean(req.body?.forceNewPairing);
  void simReconnectFlowService
    .reconnectFromVault(canonicalSessionId, forceNewPairing)
    .then(() => {
      const entries = buildCurrentFleetEntries();
      fleetTelemetryBroadcaster.emitFleetHealth(entries, true);
    })
    .catch((err) => {
      console.error(`[WhatsAppFleet] Async reconnect failed for ${maskPhoneLast4(phoneDigits)}:`, err);
    });

  res.status(202).json({
    success: true,
    data: {
      phoneDigits,
      maskedPhone: maskPhoneLast4(phoneDigits),
      sessionId: canonicalSessionId,
      mode: forceNewPairing ? 'FORCE_FRESH_QR' : 'RECONNECTING',
      status: 'RECONNECTING',
      orphanedDeviceWarning: null,
    },
  });
});

router.use('/', whatsappFleetCrudRouter);
router.use('/', createWhatsappFleetPairRouter(fleetReconnectQueueService));

export default router;
