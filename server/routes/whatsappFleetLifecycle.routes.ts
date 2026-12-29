// ============================================================================
// FILE: White-Caves-Server/server/routes/whatsappFleetLifecycle.routes.ts
// AEGIS V6.0 | Pairing Context, Mid-Flight Abort & Reject Routes (< 350 lines)
// ============================================================================

import fs from 'node:fs/promises';
import path from 'node:path';
import { Router, type Request, type Response } from 'express';
import { FleetFaultOrchestratorService } from '../services/whatsapp/faults/fleetFaultOrchestrator.service.js';
import type { WhatsAppFaultCode } from '../services/whatsapp/faults/faultTaxonomy.fp.js';
import {
  isDoublePrefixedSessionId,
  maskMsisdnAeg043p,
  normalizePhoneDigits,
} from '../services/whatsapp/fleet/fleetCanonicalIndex.fp.js';
import { toPhoneDigitsClientId } from '../services/whatsapp/sessionIdCodec.fp.js';
import { buildPairingContextSnapshot } from '../services/whatsapp/fleet/pairingContext.fp.js';
import type { FleetPairingService } from '../services/whatsapp/fleet/fleetPairing.service.js';
import { fleetTelemetryBroadcaster } from '../services/whatsapp/fleet/fleetTelemetryBroadcaster.service.js';
import { pairingHandshakeService } from '../services/whatsapp/pairingHandshake.service.js';
import { pairingSingleFlightService } from '../services/whatsapp/pairingSingleFlight.service.js';
import { lindaMultiSimPool } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { getSocketServer } from '../services/socketServer.js';
import { createLogger } from '../utils/logger.js';
import { buildCurrentFleetEntries } from './whatsappFleetControl.fp.js';

const log = createLogger('whatsappFleetLifecycle');

export interface WhatsappFleetLifecycleRouterOptions {
  fleetPairingService: FleetPairingService;
  authRoot: string;
}

const resolvePhoneDigitsParam = (raw: string): string | null => {
  const trimmed = raw.trim();
  if (!trimmed || isDoublePrefixedSessionId(trimmed)) return null;
  return normalizePhoneDigits(trimmed);
};

export function createWhatsappFleetLifecycleRouter(
  opts: WhatsappFleetLifecycleRouterOptions,
): Router {
  const router = Router();

  /**
   * GET /api/whatsapp/fleet/sims/:phoneDigits/pairing-context
   * Live pre-modal diagnostic snapshot so the frontend opens into the right view without flicker.
   */
  router.get('/sims/:phoneDigits/pairing-context', async (req: Request, res: Response) => {
    const phoneDigits = resolvePhoneDigitsParam(String(req.params.phoneDigits ?? ''));
    if (!phoneDigits) {
      res.status(400).json({ success: false, code: 'INVALID_PHONE_DIGITS', error: 'Invalid phoneDigits identifier' });
      return;
    }

    const entries = buildCurrentFleetEntries();
    const entry = entries.find((e) => e.phoneDigits === phoneDigits);
    const matched = lindaMultiSimPool
      .listPoolAccounts()
      .find((a) => normalizePhoneDigits(a.phoneNumber || a.id) === phoneDigits || a.id === phoneDigits);
    const clientId = matched?.phoneNumber ? toPhoneDigitsClientId(matched.phoneNumber) : phoneDigits;
    const sessionDir = path.join(opts.authRoot, `session-${clientId}`);
    let sessionExists = false;
    try {
      await fs.access(sessionDir);
      sessionExists = true;
    } catch (err) {
      log.warn('fs.access failed for sessionDir, falling back to entry status', {
        phoneDigits: maskMsisdnAeg043p(phoneDigits),
        err,
      });
      sessionExists = entry?.status === 'READY';
    }

    const handshakeStatus = pairingHandshakeService.getPairingStatus(phoneDigits);
    const snapshot = buildPairingContextSnapshot({
      phoneDigits,
      phoneMasked: entry?.maskedPhone ?? maskMsisdnAeg043p(phoneDigits),
      status: entry?.status ?? (sessionExists ? 'DISCONNECTED' : 'NEEDS_PAIRING'),
      lastHeartbeatAt: entry?.lastHeartbeatMs ? new Date(entry.lastHeartbeatMs).toISOString() : null,
      sessionExists,
      activeStage: handshakeStatus?.stage?.stage ?? null,
    });

    res.status(200).json({ success: true, ...snapshot });
  });

  /**
   * POST /api/whatsapp/fleet/sims/:phoneDigits/abort
   * Mid-flight abort & cleanup: terminates pending Puppeteer client, clears cooldown,
   * reverts SIM status, and emits ABORTED over Socket.IO.
   */
  router.post('/sims/:phoneDigits/abort', async (req: Request, res: Response) => {
    const phoneDigits = resolvePhoneDigitsParam(String(req.params.phoneDigits ?? ''));
    if (!phoneDigits) {
      res.status(400).json({ success: false, code: 'INVALID_PHONE_DIGITS', error: 'Invalid phoneDigits identifier' });
      return;
    }

    opts.fleetPairingService.clearCooldown(phoneDigits);
    pairingSingleFlightService.clearJob?.(phoneDigits);

    let matchedPhone: string | undefined;
    try {
      const matched = lindaMultiSimPool
        .listPoolAccounts()
        .find((a) => normalizePhoneDigits(a.phoneNumber || a.id) === phoneDigits || a.id === phoneDigits);
      matchedPhone = matched?.phoneNumber;
      await lindaMultiSimPool.disconnectAccount?.(matched?.phoneNumber || phoneDigits);
    } catch (err) {
      log.warn(`abort disconnect warning for ${maskMsisdnAeg043p(phoneDigits)}`, { err });
    }

    const clientId = matchedPhone ? toPhoneDigitsClientId(matchedPhone) : phoneDigits;
    const sessionDir = path.join(opts.authRoot, `session-${clientId}`);
    let sessionExists = false;
    try {
      await fs.access(sessionDir);
      sessionExists = true;
    } catch (err) {
      log.warn('fs.access failed during abort', { phoneDigits: maskMsisdnAeg043p(phoneDigits), err });
      sessionExists = false;
    }

    const revertedStatus = sessionExists ? 'DISCONNECTED' : 'NEEDS_PAIRING';
    const maskedPhone = maskMsisdnAeg043p(phoneDigits);
    const io = getSocketServer()?.getIO() as { emit?: (event: string, data: unknown) => void } | null;
    io?.emit?.('whatsapp:session:stage', {
      phoneDigits,
      maskedPhone,
      stage: 'ABORTED',
      status: revertedStatus,
      timestamp: new Date().toISOString(),
    });
    fleetTelemetryBroadcaster.emitFleetHealth(buildCurrentFleetEntries(), true);

    res.status(200).json({
      success: true,
      phoneDigits,
      maskedPhone,
      stage: 'ABORTED',
      status: revertedStatus,
    });
  });

  /**
   * POST /api/whatsapp/fleet/sims/:phoneDigits/reject
   * Reject newly paired session: logout, wipe LocalAuth folder, reset to NEEDS_PAIRING.
   */
  router.post('/sims/:phoneDigits/reject', async (req: Request, res: Response) => {
    const phoneDigits = resolvePhoneDigitsParam(String(req.params.phoneDigits ?? ''));
    if (!phoneDigits) {
      res.status(400).json({ success: false, code: 'INVALID_PHONE_DIGITS', error: 'Invalid phoneDigits identifier' });
      return;
    }

    opts.fleetPairingService.clearCooldown(phoneDigits);

    let matchedPhone: string | undefined;
    try {
      const matched = lindaMultiSimPool
        .listPoolAccounts()
        .find((a) => normalizePhoneDigits(a.phoneNumber || a.id) === phoneDigits || a.id === phoneDigits);
      matchedPhone = matched?.phoneNumber;
      await lindaMultiSimPool.disconnectAccount?.(matched?.phoneNumber || phoneDigits);
    } catch (err) {
      log.warn(`reject disconnect warning for ${maskMsisdnAeg043p(phoneDigits)}`, { err });
    }

    const clientId = matchedPhone ? toPhoneDigitsClientId(matchedPhone) : phoneDigits;
    const sessionDir = path.join(opts.authRoot, `session-${clientId}`);
    try {
      await fs.rm(sessionDir, { recursive: true, force: true });
    } catch (err) {
      log.warn(`reject rm warning for ${maskMsisdnAeg043p(phoneDigits)}`, { err });
    }

    const maskedPhone = maskMsisdnAeg043p(phoneDigits);
    const io = getSocketServer()?.getIO() as { emit?: (event: string, data: unknown) => void } | null;
    const payload = {
      phoneDigits,
      maskedPhone,
      status: 'NEEDS_PAIRING' as const,
      deviceLinked: false,
      updatedAt: new Date().toISOString(),
    };
    io?.emit?.('whatsapp:fleet:update', payload);
    fleetTelemetryBroadcaster.emitFleetHealth(buildCurrentFleetEntries(), true);

    res.status(200).json({
      success: true,
      phoneDigits,
      maskedPhone,
      status: 'NEEDS_PAIRING',
    });
  });

  /**
   * POST /api/whatsapp/fleet/sims/:phoneDigits/recover
   * Trigger fault-specific recovery (LOCK_CONFLICT, STALE_HEARTBEAT, BROWSER_CRASH, SESSION_INVALIDATED).
   */
  router.post('/sims/:phoneDigits/recover', async (req: Request, res: Response) => {
    const phoneDigits = resolvePhoneDigitsParam(String(req.params.phoneDigits ?? ''));
    if (!phoneDigits) {
      res.status(400).json({ success: false, code: 'INVALID_PHONE_DIGITS', error: 'Invalid phoneDigits identifier' });
      return;
    }

    const faultCode = (req.body?.faultCode as WhatsAppFaultCode | undefined) ?? 'LOCK_CONFLICT';
    const io = getSocketServer()?.getIO() as { emit?: (event: string, data: unknown) => void } | null;

    const orchestrator = new FleetFaultOrchestratorService({
      authRootDir: opts.authRoot,
      relaunchClient: async (id) => {
        await lindaMultiSimPool.disconnectAccount?.(id);
      },
      emitSocket: (event, payload) => io?.emit?.(event, payload),
    });

    const result = await orchestrator.recoverSim(phoneDigits, faultCode);
    res.status(result.ok ? 200 : 500).json({
      success: result.ok,
      phoneDigits,
      faultCode: result.faultCode,
      status: result.status,
      error: result.error,
    });
  });

  return router;
}
