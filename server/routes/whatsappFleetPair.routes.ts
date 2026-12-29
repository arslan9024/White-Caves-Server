/**
 * whatsappFleetPair.routes.ts — Single-attempt pairing and reconnect-all routes
 * for WhatsApp SIM Fleet using canonical `phoneDigits` and `.tar.gz`/`.sha256` snapshots.
 * AEG-042 (<350 lines) | AEG-043-P (masked identifiers) | TURING-HARDWARE-FAILFAST-020
 */
import { handleReconcileSim, handleSyncStatus } from './whatsappFleetReconcile.handler.js';

import path from 'node:path';
import { Router, type Request, type Response } from 'express';
import { loadPoolAccountsConfig, normalizePhoneDigits as normalizeDigitsOnly } from '../services/whatsapp/lindaPoolAccountsConfig.js';
import { pairingHandshakeService } from '../services/whatsapp/pairingHandshake.service.js';
import { mapPairingError, validatePairingPayload } from '../services/whatsapp/pairingPayload.fp.js';
import {
  getCanonicalMasterDigits,
  resolveCanonicalPhoneDigits,
} from '../services/whatsapp/sessionIdCodec.fp.js';
import {
  isDoublePrefixedSessionId,
  isReservedUnderReviewDigits,
  isSovereignMasterPhone,
  maskMsisdnAeg043p,
} from '../services/whatsapp/fleet/fleetCanonicalIndex.fp.js';
import { persistCanonicalReadySnapshot } from '../services/whatsapp/engine/pairingReadyBackup.js';
import { fleetRolePolicyService } from '../services/whatsapp/fleet/fleetRolePolicy.service.js';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
} from '../services/whatsapp/fleet/fleetRoles.constants.js';
import { getSocketServer } from '../services/socketServer.js';
import { fleetTelemetryBroadcaster } from '../services/whatsapp/fleet/fleetTelemetryBroadcaster.service.js';
import type { FleetReconnectQueueService } from '../services/whatsapp/fleet/fleetReconnectQueue.service.js';
import { FleetPairingService } from '../services/whatsapp/fleet/fleetPairing.service.js';
import { buildFleetViewModel } from '../services/whatsapp/fleet/fleetViewModel.fp.js';
import { fleetBootSemaphore } from '../services/whatsapp/fleetBootSemaphore.service.js';
import { lindaMultiSimPool } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { isSimUnderReview } from '../services/whatsapp/fleet/fleetTelemetryPayload.fp.js';
import { buildCurrentFleetEntries } from './whatsappFleetControl.fp.js';
import { pairingSingleFlightService } from '../services/whatsapp/pairingSingleFlight.service.js';
import { createWhatsappFleetLifecycleRouter } from './whatsappFleetLifecycle.routes.js';
import { whatsAppFleetPersistenceService } from '../services/whatsapp/WhatsAppFleetPersistenceService.js';
import { toE164Digits } from './whatsappFleetPair.fp.js';
import { createLogger } from '../utils/logger.js';
import {
  FLEET_MASTER_HOURLY_LIMIT,
  FLEET_PAIR_RETRY_AFTER_SEC,
  FLEET_SERVANT_HOURLY_LIMIT,
} from '../services/whatsapp/fleet.constants.js';

const log = createLogger('WhatsappFleetPair');
const MASTER_SIM_HOURLY_LIMIT = FLEET_MASTER_HOURLY_LIMIT;
const SERVANT_SIM_HOURLY_LIMIT = FLEET_SERVANT_HOURLY_LIMIT;
const DEFAULT_PAIR_RETRY_AFTER_SEC = FLEET_PAIR_RETRY_AFTER_SEC;
const fleetPairingService = new FleetPairingService();

export interface WhatsappFleetPairRouterOptions {
  authRoot?: string;
  backupsRoot?: string;
}

export function createWhatsappFleetPairRouter(
  fleetReconnectQueueService: FleetReconnectQueueService,
  opts?: WhatsappFleetPairRouterOptions,
): Router {
  const router = Router();
  const authRoot = path.resolve(
    opts?.authRoot ?? process.env.WWEBJS_AUTH_ROOT ?? CANONICAL_AUTH_ROOT_DIR,
  );
  const backupsRoot = path.resolve(
    opts?.backupsRoot ?? process.env.WWEBJS_BACKUPS_ROOT ?? CANONICAL_BACKUPS_ROOT_DIR,
  );

  const handleFleetPairOrReconnect = async (req: Request, res: Response): Promise<void> => {
    const rawPhoneParam = String(req.params.phoneDigits ?? '').trim();
    if (!rawPhoneParam || isDoublePrefixedSessionId(rawPhoneParam)) {
      res.status(400).json({
        success: false,
        error: 'Invalid or double-prefixed phoneDigits identifier',
        code: isDoublePrefixedSessionId(rawPhoneParam) ? 'DOUBLE_PREFIX_FORBIDDEN' : 'INVALID_PHONE_DIGITS',
      });
      return;
    }

    const accounts = loadPoolAccountsConfig();
    const fleetDigits = accounts.map((a) => normalizeDigitsOnly(a.phoneNumber)).filter(Boolean);
    const masterDigits = getCanonicalMasterDigits();
    const policy = await fleetRolePolicyService.getPolicyBySim(rawPhoneParam);
    const resolvedParamDigits = resolveCanonicalPhoneDigits(rawPhoneParam, fleetDigits, masterDigits);

    if (rawPhoneParam.includes('***') && !policy && !resolvedParamDigits) {
      res.status(400).json({
        success: false,
        error: 'Unresolvable masked phoneDigits identifier',
        code: 'INVALID_MASKED_PHONE_DIGITS',
      });
      return;
    }

    const rawBodyPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const isUnderReview =
      (await fleetRolePolicyService.isSimUnderReview(rawPhoneParam)) ||
      (rawBodyPhone ? await fleetRolePolicyService.isSimUnderReview(rawBodyPhone) : false) ||
      isReservedUnderReviewDigits(rawPhoneParam) ||
      isReservedUnderReviewDigits(rawBodyPhone) ||
      isSimUnderReview(rawPhoneParam) ||
      isSimUnderReview(rawBodyPhone);

    if (isUnderReview) {
      res.status(409).json({
        success: false,
        error: `SIM ${maskMsisdnAeg043p(rawBodyPhone || rawPhoneParam)} is UNDER_REVIEW and strictly read-only.`,
        code: 'SIM_UNDER_REVIEW',
      });
      return;
    }

    const rawBodyDigits = rawBodyPhone && !rawBodyPhone.includes('*') ? normalizeDigitsOnly(rawBodyPhone) : '';
    const last4Hint = normalizeDigitsOnly(policy?.maskedMsisdn || rawBodyPhone || rawPhoneParam).slice(-4);
    const preMatchedAccount = accounts.find(
      (a) =>
        a.id === rawPhoneParam ||
        a.id === resolvedParamDigits ||
        (resolvedParamDigits ? normalizeDigitsOnly(a.phoneNumber) === resolvedParamDigits : false) ||
        (rawBodyDigits.length >= 8 && normalizeDigitsOnly(a.phoneNumber) === rawBodyDigits) ||
        (last4Hint.length === 4 && normalizeDigitsOnly(a.phoneNumber).endsWith(last4Hint)),
    );

    const resolvedPhone =
      toE164Digits(rawBodyDigits.length >= 8 ? rawBodyDigits : undefined) ||
      toE164Digits(resolvedParamDigits ?? undefined) ||
      toE164Digits(policy?.phoneDigits) ||
      toE164Digits(preMatchedAccount?.phoneNumber) ||
      (isSovereignMasterPhone(rawPhoneParam, masterDigits) ? toE164Digits(masterDigits) : undefined);

    const canonicalPhoneDigits = resolvedPhone ?? resolvedParamDigits ?? rawPhoneParam;

    const validation = validatePairingPayload({
      phoneDigits: canonicalPhoneDigits,
      rolePool: typeof req.body?.rolePool === 'string' ? req.body.rolePool : undefined,
      role: typeof req.body?.role === 'string' ? req.body.role : undefined,
      phone: resolvedPhone,
      method: typeof req.body?.method === 'string' ? req.body.method : 'code',
      forceFreshPair: Boolean(req.body?.forceFreshPair),
    } as unknown as Parameters<typeof validatePairingPayload>[0]);

    if (!validation.ok) {
      res.status(validation.error.status).json({
        success: false,
        error: validation.error.message,
        code: validation.error.code,
      });
      return;
    }

    const { digits, method, forceFreshPair } = validation.value;
    const pairingKey = digits || canonicalPhoneDigits;
    const io = getSocketServer()?.getIO();
    const emitSocket = (event: string, payload: unknown) => {
      (io as unknown as { emit?: (ev: string, data: unknown) => void })?.emit?.(event, payload);
    };

    // Single-flight mutex: attach to existing active job instead of launching a second Chromium instance
    if (pairingSingleFlightService.isActive(pairingKey)) {
      const currentStatus = pairingHandshakeService.getPairingStatus(pairingKey);
      res.status(202).json({
        success: true,
        accepted: true,
        inProgress: true,
        phoneDigits: pairingKey,
        maskedMsisdn: maskMsisdnAeg043p(pairingKey),
        stage: currentStatus.stage,
        stageHistory: currentStatus.stageHistory,
        result: currentStatus.result,
      });
      return;
    }

    const initialStage = pairingHandshakeService.emitStage(
      pairingKey,
      'CLEANING_LOCKS',
      digits,
      emitSocket,
    );

    const jobPromise = (async () => {
      try {
        const pairRes = await fleetPairingService.requestPairing(
          pairingKey,
          async () => {
            const handshake = await pairingHandshakeService.startHandshake({
              phoneDigits: pairingKey,
              digits,
              method,
              forceFreshPair,
              emitSocket,
              onPairedReady: async (pairedDigits: string) => {
                const targetDigits = normalizeDigitsOnly(pairedDigits) || pairingKey;
                const registered = await fleetRolePolicyService.registerPairedSim({
                  phoneDigits: targetDigits,
                  rawPhone: digits || targetDigits,
                });
                const isMaster = isSovereignMasterPhone(registered.phoneDigits, masterDigits);
                lindaMultiSimPool.upsertPoolAccount({
                  id: registered.phoneDigits,
                  phoneNumber: digits || `+${registered.phoneDigits}`,
                  sessionId: registered.sessionId,
                  displayName: registered.maskedMsisdn,
                  role: isMaster ? 'master' : 'servant',
                  simTier: isMaster ? 'PRIMARY_MASTER_CLOSER' : 'HUNTER_OUTREACH',
                  hourlyLimit: isMaster ? MASTER_SIM_HOURLY_LIMIT : SERVANT_SIM_HOURLY_LIMIT,
                });
                lindaMultiSimPool.clearSimErrorCooldown(registered.phoneDigits);
                persistCanonicalReadySnapshot(registered.phoneDigits, authRoot, backupsRoot);
                void whatsAppFleetPersistenceService
                  .recordLifecycleEvent({
                    phoneDigits: registered.phoneDigits,
                    sessionId: registered.sessionId,
                    eventType: 'READY',
                    state: 'READY',
                  } as unknown as Parameters<typeof whatsAppFleetPersistenceService.recordLifecycleEvent>[0])
                  .catch((persistErr: unknown) => {
                    log.warn('recordLifecycleEvent failed after READY', {
                      phoneDigits: maskMsisdnAeg043p(registered.phoneDigits),
                      error: persistErr instanceof Error ? persistErr.message : String(persistErr),
                    });
                  });
                let connectSucceeded = true;
                try {
                  const launchResult = await fleetBootSemaphore.acquireAndLaunch(registered.phoneDigits, () =>
                    lindaMultiSimPool.connectAccount(registered.phoneDigits),
                  );
                  if (launchResult && typeof launchResult === 'object' && 'ok' in launchResult && !launchResult.ok) {
                    connectSucceeded = false;
                  }
                } catch (connectErr) {
                  connectSucceeded = false;
                  log.warn('connectAccount after READY failed', connectErr);
                }
                const readyTimestamp = new Date().toISOString();
                const readyPayload = {
                  phoneDigits: registered.phoneDigits,
                  sessionId: registered.sessionId,
                  maskedMsisdn: registered.maskedMsisdn,
                  roleTier: registered.roleTier,
                  approvalStatus: registered.approvalStatus,
                  status: connectSucceeded ? ('READY' as const) : ('DISCONNECTED' as const),
                  state: connectSucceeded ? ('READY' as const) : ('DISCONNECTED' as const),
                  deviceLinked: connectSucceeded,
                  updatedAt: readyTimestamp,
                  timestamp: readyTimestamp,
                };
                emitSocket('whatsapp:fleet:update', readyPayload);
                emitSocket('whatsapp:fleet:status', readyPayload);
                fleetTelemetryBroadcaster.emitFleetHealth(buildCurrentFleetEntries(), true);
              },
            } as unknown as Parameters<typeof pairingHandshakeService.startHandshake>[0]);
            return handshake.code ?? null;
          },
          Date.now(),
          forceFreshPair,
        );
        if (!pairRes.accepted) {
          const retrySec = pairRes.retryAfterSec ?? DEFAULT_PAIR_RETRY_AFTER_SEC;
          pairingHandshakeService.emitStage(pairingKey, 'ERROR', digits, emitSocket, {
            error: `Pairing cooldown active. Retry in ${retrySec}s.`,
            retryAfterSeconds: retrySec,
            message: `Pairing cooldown active. Retry in ${retrySec}s.`,
          });
        }
      } catch (err) {
        log.error(`Async pair failed for ${maskMsisdnAeg043p(pairingKey)}`, err);
        const mapped = mapPairingError(err);
        pairingHandshakeService.emitStage(pairingKey, 'ERROR', digits, emitSocket, {
          error: mapped.message,
          retryAfterSeconds: mapped.retryAfterSeconds ?? null,
          message: mapped.message,
        });
      }
    })();

    pairingSingleFlightService.registerJob(pairingKey, jobPromise);

    res.status(202).json({
      success: true,
      accepted: true,
      inProgress: true,
      phoneDigits: pairingKey,
      maskedMsisdn: maskMsisdnAeg043p(pairingKey),
      stage: initialStage,
      stageHistory: pairingSingleFlightService.getStageHistory(pairingKey),
    });
  };

  router.post('/:phoneDigits/pair', handleFleetPairOrReconnect);
  router.get('/sims/:phoneDigits/pairing-status', (req: Request, res: Response) => {
    const rawPhoneParam = String(req.params.phoneDigits ?? '').trim();
    if (!rawPhoneParam || isDoublePrefixedSessionId(rawPhoneParam)) {
      res.status(400).json({ success: false, code: 'INVALID_PHONE_DIGITS', error: 'Invalid phoneDigits identifier' });
      return;
    }
    const fleetDigits = loadPoolAccountsConfig()
      .map((acc) => normalizeDigitsOnly(acc.phoneNumber))
      .filter(Boolean);
    const phoneDigits =
      resolveCanonicalPhoneDigits(rawPhoneParam, fleetDigits, getCanonicalMasterDigits()) ?? rawPhoneParam;
    const status = pairingHandshakeService.getPairingStatus(phoneDigits);
    res.status(200).json({ success: true, phoneDigits, ...status });
  });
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

  router.post('/:phoneDigits/sync-status', handleSyncStatus);

  router.post('/sims/:phoneDigits/reconcile', handleReconcileSim);

  router.use(createWhatsappFleetLifecycleRouter({ fleetPairingService, authRoot }));

  return router;
}
