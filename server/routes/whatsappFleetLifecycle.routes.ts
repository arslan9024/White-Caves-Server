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
  formatCanonicalSimId,
  isDoublePrefixedSessionId,
  maskMsisdnAeg043p,
  parseCanonicalSimIndex,
  toCanonicalLocalAuthClientId,
} from '../services/whatsapp/fleet/fleetCanonicalIndex.fp.js';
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

const resolveSimIdParam = (raw: string): string | null => {
  const trimmed = raw.trim();
  if (!trimmed || isDoublePrefixedSessionId(trimmed)) return null;
  const idx = parseCanonicalSimIndex(trimmed);
  return idx !== null ? formatCanonicalSimId(idx) : trimmed;
};

export function createWhatsappFleetLifecycleRouter(
  opts: WhatsappFleetLifecycleRouterOptions,
): Router {
  const router = Router();

  /**
   * GET /api/whatsapp/fleet/sims/:simId/pairing-context
   * Live pre-modal diagnostic snapshot so the frontend opens into the right view without flicker.
   */
  router.get('/sims/:simId/pairing-context', async (req: Request, res: Response) => {
    const canonicalSimId = resolveSimIdParam(String(req.params.simId ?? ''));
    if (!canonicalSimId) {
      res.status(400).json({ success: false, error: 'Invalid SIM identifier' });
      return;
    }

    const entries = buildCurrentFleetEntries();
    const entry = entries.find((e) => e.simId === canonicalSimId);
    const clientId = toCanonicalLocalAuthClientId(canonicalSimId);
    const sessionDir = path.join(opts.authRoot, `session-${clientId}`);
    let sessionExists = false;
    try {
      await fs.access(sessionDir);
      sessionExists = true;
    } catch (err) {
      log.warn('fs.access failed for sessionDir, falling back to entry status', { canonicalSimId, err });
      sessionExists = entry?.status === 'READY';
    }

    const handshakeStatus = pairingHandshakeService.getPairingStatus(canonicalSimId);
    const snapshot = buildPairingContextSnapshot({
      simId: canonicalSimId,
      phoneMasked: entry?.maskedPhone ?? maskMsisdnAeg043p(canonicalSimId),
      status: entry?.status ?? (sessionExists ? 'DISCONNECTED' : 'NEEDS_PAIRING'),
      lastHeartbeatAt: entry?.lastHeartbeatMs ? new Date(entry.lastHeartbeatMs).toISOString() : null,
      sessionExists,
      activeStage: handshakeStatus?.stage?.stage ?? null,
    });

    res.status(200).json({ success: true, ...snapshot });
  });

  /**
   * POST /api/whatsapp/fleet/sims/:simId/abort
   * Mid-flight abort & cleanup: terminates pending Puppeteer client, clears cooldown,
   * reverts SIM status, and emits ABORTED over Socket.IO.
   */
  router.post('/sims/:simId/abort', async (req: Request, res: Response) => {
    const canonicalSimId = resolveSimIdParam(String(req.params.simId ?? ''));
    if (!canonicalSimId) {
      res.status(400).json({ success: false, error: 'Invalid SIM identifier' });
      return;
    }

    opts.fleetPairingService.clearCooldown(canonicalSimId);
    pairingSingleFlightService.clearJob?.(canonicalSimId);

    try {
      const idx = Number.parseInt(canonicalSimId.replace(/^sim-/i, ''), 10);
      const matched = Number.isFinite(idx)
        ? lindaMultiSimPool.listPoolAccounts().find((a) => a.simIndex === idx || a.id === canonicalSimId)
        : undefined;
      await lindaMultiSimPool.disconnectAccount?.(matched?.phoneNumber || canonicalSimId);
    } catch (err) {
      log.warn(`abort disconnect warning for ${canonicalSimId}`, { err });
    }

    const clientId = toCanonicalLocalAuthClientId(canonicalSimId);
    const sessionDir = path.join(opts.authRoot, `session-${clientId}`);
    let sessionExists = false;
    try {
      await fs.access(sessionDir);
      sessionExists = true;
    } catch (err) {
      log.warn('fs.access failed during abort', { canonicalSimId, err });
      sessionExists = false;
    }

    const revertedStatus = sessionExists ? 'DISCONNECTED' : 'NEEDS_PAIRING';
    const io = getSocketServer()?.getIO() as { emit?: (event: string, data: unknown) => void } | null;
    io?.emit?.('whatsapp:session:stage', {
      simId: canonicalSimId,
      stage: 'ABORTED',
      status: revertedStatus,
      timestamp: new Date().toISOString(),
    });
    fleetTelemetryBroadcaster.emitFleetHealth(buildCurrentFleetEntries(), true);

    res.status(200).json({
      success: true,
      simId: canonicalSimId,
      stage: 'ABORTED',
      status: revertedStatus,
    });
  });

  /**
   * POST /api/whatsapp/fleet/sims/:simId/reject
   * Reject newly paired session: logout, wipe LocalAuth folder, reset to NEEDS_PAIRING.
   */
  router.post('/sims/:simId/reject', async (req: Request, res: Response) => {
    const canonicalSimId = resolveSimIdParam(String(req.params.simId ?? ''));
    if (!canonicalSimId) {
      res.status(400).json({ success: false, error: 'Invalid SIM identifier' });
      return;
    }

    opts.fleetPairingService.clearCooldown(canonicalSimId);

    try {
      const idx = Number.parseInt(canonicalSimId.replace(/^sim-/i, ''), 10);
      const matched = Number.isFinite(idx)
        ? lindaMultiSimPool.listPoolAccounts().find((a) => a.simIndex === idx || a.id === canonicalSimId)
        : undefined;
      await lindaMultiSimPool.disconnectAccount?.(matched?.phoneNumber || canonicalSimId);
    } catch (err) {
      log.warn(`reject disconnect warning for ${canonicalSimId}`, { err });
    }

    const clientId = toCanonicalLocalAuthClientId(canonicalSimId);
    const sessionDir = path.join(opts.authRoot, `session-${clientId}`);
    try {
      await fs.rm(sessionDir, { recursive: true, force: true });
    } catch (err) {
      log.warn(`reject rm warning for ${canonicalSimId}`, { err });
    }

    const io = getSocketServer()?.getIO() as { emit?: (event: string, data: unknown) => void } | null;
    const payload = {
      simId: canonicalSimId,
      status: 'NEEDS_PAIRING' as const,
      deviceLinked: false,
      updatedAt: new Date().toISOString(),
    };
    io?.emit?.('whatsapp:fleet:update', payload);
    fleetTelemetryBroadcaster.emitFleetHealth(buildCurrentFleetEntries(), true);

    res.status(200).json({
      success: true,
      simId: canonicalSimId,
      status: 'NEEDS_PAIRING',
    });
  });

  /**
   * POST /api/whatsapp/fleet/sims/:simId/recover
   * Trigger fault-specific recovery (LOCK_CONFLICT, STALE_HEARTBEAT, BROWSER_CRASH, SESSION_INVALIDATED).
   */
  router.post('/sims/:simId/recover', async (req: Request, res: Response) => {
    const canonicalSimId = resolveSimIdParam(String(req.params.simId ?? ''));
    if (!canonicalSimId) {
      res.status(400).json({ success: false, error: 'Invalid SIM identifier' });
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

    const result = await orchestrator.recoverSim(canonicalSimId, faultCode);
    res.status(result.ok ? 200 : 500).json({
      success: result.ok,
      simId: canonicalSimId,
      faultCode: result.faultCode,
      status: result.status,
      error: result.error,
    });
  });

  return router;
}
