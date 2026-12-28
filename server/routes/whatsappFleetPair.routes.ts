/**
 * whatsappFleetPair.routes.ts — Single-attempt pairing and reconnect-all routes
 * for WhatsApp SIM Fleet using canonical `sim-0..N` and `.tar.gz`/`.sha256` snapshots.
 * AEG-042 (<350 lines) | AEG-043-P (masked identifiers) | TURING-HARDWARE-FAILFAST-020
 */
import { handleReconcileSim, handleSyncStatus } from './whatsappFleetReconcile.handler.js';

import path from 'node:path';
import { Router, type Request, type Response } from 'express';
import { loadPoolAccountsConfig, normalizePhoneDigits } from '../services/whatsapp/lindaPoolAccountsConfig.js';
import { pairingHandshakeService } from '../services/whatsapp/pairingHandshake.service.js';
import { promoteSimReadyState } from '../services/whatsapp/promoteSimReadyState.js';
import {
  evaluateThreeWaySimTruth,
  probeLiveSocketStateWithTimeout,
} from '../services/whatsapp/fleet/fleetTruthProbe.fp.js';
import { mapPairingError, validatePairingPayload } from '../services/whatsapp/pairingPayload.fp.js';
import {
  getCanonicalMasterDigits,
  resolveCanonicalSimId,
} from '../services/whatsapp/sessionIdCodec.fp.js';
import {
  formatCanonicalSimId,
  isDoublePrefixedSessionId,
  isReservedUnderReviewDigits,
  maskMsisdnAeg043p,
  parseCanonicalSimIndex,
} from '../services/whatsapp/fleet/fleetCanonicalIndex.fp.js';
import { persistCanonicalReadySnapshot } from '../services/whatsapp/engine/pairingReadyBackup.js';
import { fleetRolePolicyService } from '../services/whatsapp/fleet/fleetRolePolicy.service.js';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
  SOVEREIGN_MASTER_SIM_INDEX,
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
  FLEET_MASTER_SESSION_ID,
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
    const rawSimId = String(req.params.simId ?? '').trim();
    if (!rawSimId || isDoublePrefixedSessionId(rawSimId)) {
      res.status(400).json({
        success: false,
        error: 'Invalid or double-prefixed SIM identifier',
        code: isDoublePrefixedSessionId(rawSimId) ? 'DOUBLE_PREFIX_FORBIDDEN' : 'INVALID_SIM_ID',
      });
      return;
    }

    const accounts = loadPoolAccountsConfig();
    const fleetIds = accounts.map((a) => a.sessionId || `session-${normalizePhoneDigits(a.phoneNumber)}`);
    const masterDigits = getCanonicalMasterDigits();
    const policy = await fleetRolePolicyService.getPolicyBySim(rawSimId);
    const resolvedLegacy = resolveCanonicalSimId(rawSimId, fleetIds, masterDigits);

    if (rawSimId.includes('***') && !policy && !resolvedLegacy) {
      res.status(400).json({
        success: false,
        error: 'Unresolvable masked SIM identifier',
        code: 'INVALID_MASKED_SIM_ID',
      });
      return;
    }

    const rawBodyPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const isUnderReview =
      (await fleetRolePolicyService.isSimUnderReview(rawSimId)) ||
      (rawBodyPhone ? await fleetRolePolicyService.isSimUnderReview(rawBodyPhone) : false) ||
      isReservedUnderReviewDigits(rawSimId) ||
      isReservedUnderReviewDigits(rawBodyPhone) ||
      isSimUnderReview(rawSimId) ||
      isSimUnderReview(rawBodyPhone);

    if (isUnderReview) {
      res.status(409).json({
        success: false,
        error: `SIM ${maskMsisdnAeg043p(rawBodyPhone || rawSimId)} is UNDER_REVIEW and strictly read-only.`,
        code: 'SIM_UNDER_REVIEW',
      });
      return;
    }

    const rawBodyDigits = rawBodyPhone && !rawBodyPhone.includes('*') ? normalizePhoneDigits(rawBodyPhone) : '';
    const last4Hint = normalizePhoneDigits(policy?.maskedMsisdn || rawBodyPhone || rawSimId).slice(-4);
    const preMatchedAccount = accounts.find(
      (a) =>
        a.id === rawSimId ||
        a.sessionId === resolvedLegacy ||
        (rawBodyDigits.length >= 8 && normalizePhoneDigits(a.phoneNumber) === rawBodyDigits) ||
        (last4Hint.length === 4 && normalizePhoneDigits(a.phoneNumber).endsWith(last4Hint)),
    );

    let simIndex =
      preMatchedAccount?.simIndex ??
      parseCanonicalSimIndex(preMatchedAccount?.id ?? '') ??
      policy?.simIndex ??
      parseCanonicalSimIndex(rawSimId) ??
      parseCanonicalSimIndex(resolvedLegacy ?? '');
    if (simIndex === null) {
      const roles = await fleetRolePolicyService.listSimRoles();
      const maxIndex = roles.reduce((max, r) => (r.simIndex > max ? r.simIndex : max), 0);
      simIndex = Math.max(1, maxIndex + 1);
    }
    const canonicalSimId = formatCanonicalSimId(simIndex);
    const matchedAccount =
      preMatchedAccount ??
      accounts.find((a) => a.simIndex === simIndex || a.id === canonicalSimId);
    const dynamicSimId = matchedAccount?.id || canonicalSimId;

    const resolvedPhone =
      toE164Digits(rawBodyDigits.length >= 8 ? rawBodyDigits : undefined) ||
      toE164Digits(matchedAccount?.phoneNumber) ||
      (simIndex === SOVEREIGN_MASTER_SIM_INDEX ||
      rawSimId === FLEET_MASTER_SESSION_ID ||
      (masterDigits.length >= 4 && rawSimId.endsWith(masterDigits.slice(-4)))
        ? toE164Digits(masterDigits)
        : undefined);

    const validation = validatePairingPayload({
      simId: canonicalSimId,
      rolePool: typeof req.body?.rolePool === 'string' ? req.body.rolePool : undefined,
      role: typeof req.body?.role === 'string' ? req.body.role : undefined,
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
    const io = getSocketServer()?.getIO();
    const emitSocket = (event: string, payload: unknown) => {
      (io as unknown as { emit?: (ev: string, data: unknown) => void })?.emit?.(event, payload);
    };

    // Single-flight mutex: attach to existing active job instead of launching a second Chromium instance
    if (pairingSingleFlightService.isActive(canonicalSimId)) {
      const currentStatus = pairingHandshakeService.getPairingStatus(canonicalSimId);
      res.status(202).json({
        success: true,
        accepted: true,
        inProgress: true,
        simIndex,
        simId: canonicalSimId,
        maskedMsisdn: maskMsisdnAeg043p(digits || canonicalSimId),
        stage: currentStatus.stage,
        stageHistory: currentStatus.stageHistory,
        result: currentStatus.result,
      });
      return;
    }

    const initialStage = pairingHandshakeService.emitStage(
      canonicalSimId,
      'CLEANING_LOCKS',
      digits,
      emitSocket,
    );

    const jobPromise = (async () => {
      try {
        const pairRes = await fleetPairingService.requestPairing(canonicalSimId, async () => {
          const handshake = await pairingHandshakeService.startHandshake({
            simId: canonicalSimId,
            digits,
            method,
            forceFreshPair,
            emitSocket,
            onPairedReady: async (pairedSimId) => {
              const pairedIndex = parseCanonicalSimIndex(pairedSimId) ?? simIndex;
              const registered = await fleetRolePolicyService.registerPairedSim({
                simIndex: pairedIndex,
                rawPhone: digits,
              });
              lindaMultiSimPool.upsertPoolAccount({
                id: registered.simId,
                simIndex: registered.simIndex,
                sessionId: registered.simId,
                displayName: registered.maskedMsisdn,
                phoneNumber: digits,
                role: registered.simIndex === 0 ? 'master' : 'servant',
                simTier: registered.simIndex === 0 ? 'PRIMARY_MASTER_CLOSER' : 'HUNTER_OUTREACH',
                hourlyLimit: registered.simIndex === 0 ? MASTER_SIM_HOURLY_LIMIT : SERVANT_SIM_HOURLY_LIMIT,
              });
              lindaMultiSimPool.clearSimErrorCooldown(registered.simId);
              persistCanonicalReadySnapshot(registered.simId, authRoot, backupsRoot);
              void whatsAppFleetPersistenceService.recordLifecycleEvent({
                simId: registered.simId,
                sessionId: registered.simId,
                eventType: 'READY',
                state: 'READY',
              }).catch((persistErr: unknown) => {
                log.warn('recordLifecycleEvent failed after READY', {
                  simId: maskMsisdnAeg043p(registered.simId),
                  error: persistErr instanceof Error ? persistErr.message : String(persistErr),
                });
              });
              let connectSucceeded = true;
              try {
                const launchResult = await fleetBootSemaphore.acquireAndLaunch(registered.simId, () =>
                  lindaMultiSimPool.connectAccount(canonicalSimId),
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
                simIndex: registered.simIndex,
                simId: registered.simId,
                sessionId: registered.simId,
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
          });
          return handshake.code ?? null;
        }, Date.now(), forceFreshPair);
        if (!pairRes.accepted) {
          const retrySec = pairRes.retryAfterSec ?? DEFAULT_PAIR_RETRY_AFTER_SEC;
          pairingHandshakeService.emitStage(canonicalSimId, 'ERROR', digits, emitSocket, {
            error: `Pairing cooldown active. Retry in ${retrySec}s.`,
            retryAfterSeconds: retrySec,
            message: `Pairing cooldown active. Retry in ${retrySec}s.`,
          });
        }
      } catch (err) {
        log.error(`Async pair failed for ${maskMsisdnAeg043p(canonicalSimId)}`, err);
        const mapped = mapPairingError(err);
        pairingHandshakeService.emitStage(canonicalSimId, 'ERROR', digits, emitSocket, {
          error: mapped.message,
          retryAfterSeconds: mapped.retryAfterSeconds ?? null,
          message: mapped.message,
        });
      }
    })();

    pairingSingleFlightService.registerJob(canonicalSimId, jobPromise);

    res.status(202).json({
      success: true,
      accepted: true,
      inProgress: true,
      simIndex,
      simId: canonicalSimId,
      maskedMsisdn: maskMsisdnAeg043p(digits || canonicalSimId),
      stage: initialStage,
      stageHistory: pairingSingleFlightService.getStageHistory(canonicalSimId),
    });
  };

  router.post('/:simId/pair', handleFleetPairOrReconnect);
  router.get('/sims/:simId/pairing-status', (req: Request, res: Response) => {
    const rawSimId = String(req.params.simId ?? '').trim();
    if (!rawSimId || isDoublePrefixedSessionId(rawSimId)) {
      res.status(400).json({ success: false, error: 'Invalid SIM identifier' });
      return;
    }
    const parsedIndex = parseCanonicalSimIndex(rawSimId);
    let canonicalSimId = parsedIndex !== null ? formatCanonicalSimId(parsedIndex) : rawSimId;
    if (parsedIndex === null) {
      const rawDigits = rawSimId.replace(/\D/g, '');
      const matched = rawDigits
        ? loadPoolAccountsConfig().find((acc) => acc.phoneNumber.replace(/\D/g, '') === rawDigits)
        : undefined;
      if (matched) {
        const matchedIndex = parseCanonicalSimIndex(matched.id);
        canonicalSimId = matchedIndex !== null ? formatCanonicalSimId(matchedIndex) : matched.id;
      }
    }
    const status = pairingHandshakeService.getPairingStatus(canonicalSimId);
    res.status(200).json({ success: true, simId: canonicalSimId, ...status });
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

  router.post('/:simId/sync-status', handleSyncStatus);

  router.post('/sims/:simId/reconcile', handleReconcileSim);

  router.use(createWhatsappFleetLifecycleRouter({ fleetPairingService, authRoot }));

  return router;
}
