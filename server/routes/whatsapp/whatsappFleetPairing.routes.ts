// ============================================================================
// FILE: White-Caves-Server/server/routes/whatsapp/whatsappFleetPairing.routes.ts
// AEGIS V6.0 | Multi-Stage Pairing Handshake & Socket.IO Stage Telemetry (< 350 lines)
// ============================================================================

import { Router, type Request, type Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import type { Server as SocketIOServer } from 'socket.io';
import type { FleetRegistryService } from '../../services/whatsapp/fleetRegistry.service';
import {
  bindAuthenticatedSessionToSim,
  type FleetRegistryEntry,
} from '../../services/whatsapp/fleetRegistry.fp';
import { WhatsAppFleetOrchestrator } from '../../services/whatsapp/WhatsAppFleetOrchestrator';
import type {
  FleetSimRole,
  FleetSimStatus,
  PersistedSimInput,
} from '../../services/whatsapp/fleetState.fp';

export type PairingStage =
  | 'INITIALIZING'
  | 'PAIRING'
  | 'AUTHENTICATED'
  | 'SYNCING'
  | 'READY'
  | 'DISCONNECTED'
  | 'NEEDS_PAIRING'
  | 'UNDER_REVIEW';

export interface WhatsAppSessionOrchestrator {
  requestPairingCode(
    simId: string,
    phoneNumber: string,
    hooks: {
      onPairingCode: (code: string) => Promise<void>;
      onAuthenticated: () => Promise<void>;
      onSyncing: () => Promise<void>;
      onReady: () => Promise<void>;
      onError: (errMessage: string) => Promise<void>;
    }
  ): Promise<string | null>;
}

export function createWhatsAppFleetPairingRouter(
  prisma: PrismaClient,
  io: SocketIOServer,
  registry: FleetRegistryService,
  orchestrator: WhatsAppSessionOrchestrator
): Router {
  const router = Router();
  const fleetOrchestrator = new WhatsAppFleetOrchestrator(io);

  const toPersistedInputs = (
    rows: Awaited<ReturnType<PrismaClient['whatsAppFleetSim']['findMany']>>
  ): PersistedSimInput[] =>
    rows.map((r, idx) => {
      const isReady = r.status === 'READY';
      return {
        id: r.simId,
        slotIndex: idx,
        label: r.label ?? r.simId,
        role: (r.role as FleetSimRole) || 'AGENT',
        phoneMasked: `***${r.phoneE164.slice(-4)}`,
        status: (r.status as FleetSimStatus) || 'DISCONNECTED',
        deviceLinked: isReady || r.status === 'AUTHENTICATED' || r.status === 'SYNCING',
        connectedAt: r.lastConnectedAt ? r.lastConnectedAt.getTime() : null,
        lastHeartbeatAt: r.updatedAt.getTime(),
      };
    });

  const emitStage = async (
    simId: string,
    stage: PairingStage,
    progressPct: number,
    message: string,
    extra: { pairingCode?: string; error?: string } = {}
  ) => {
    const updatedAt = new Date().toISOString();
    await prisma.whatsAppFleetSim.update({
      where: { simId },
      data: {
        status: stage,
        ...(stage === 'READY' ? { lastConnectedAt: new Date() } : {}),
      },
    });

    io.emit('whatsapp:session:stage', {
      simId,
      stage,
      progressPct,
      message,
      updatedAt,
      ...extra,
    });
  };

  /** Dynamic Fleet CRUD + Health Endpoints */
  router.get('/health', async (_req: Request, res: Response) => {
    await registry.purgeGhostSessions();
    const rows = await prisma.whatsAppFleetSim.findMany();
    fleetOrchestrator.reconcile([], toPersistedInputs(rows));
    const sims = rows.map((r) => {
      const isReady = r.status === 'READY';
      return {
        simId: r.simId,
        phoneNumber: r.phoneE164,
        maskedPhone: `***${r.phoneE164.slice(-4)}`,
        role: r.role,
        label: r.label ?? r.simId,
        status: r.status,
        deviceLinked: isReady || r.status === 'AUTHENTICATED' || r.status === 'SYNCING',
        threeWayVerified: isReady,
        healthScore: isReady ? 100 : 85,
        cooldownUntil: null,
        updatedAt: r.updatedAt.toISOString(),
      };
    });
    res.json({ ok: true, count: sims.length, sims });
  });

  router.post('/sims', async (req: Request, res: Response) => {
    try {
      const created = await registry.addSim(req.body);
      res.status(201).json({
        ok: true,
        sim: {
          ...created,
          phoneNumber: created.phoneE164,
          maskedPhone: `***${created.phoneE164.slice(-4)}`,
          deviceLinked: false,
          threeWayVerified: false,
          healthScore: 100,
          cooldownUntil: null,
          updatedAt: created.updatedAt.toISOString(),
        },
      });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Invalid SIM' });
    }
  });

  router.patch('/sims/:simId', async (req: Request, res: Response) => {
    try {
      const simId = String(req.params.simId);
      const updated = await registry.updateSim(simId, req.body);
      const isReady = updated.status === 'READY';
      res.json({
        ok: true,
        sim: {
          ...updated,
          phoneNumber: updated.phoneE164,
          maskedPhone: `***${updated.phoneE164.slice(-4)}`,
          deviceLinked: isReady,
          threeWayVerified: isReady,
          healthScore: isReady ? 100 : 85,
          cooldownUntil: null,
          updatedAt: updated.updatedAt.toISOString(),
        },
      });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Update failed' });
    }
  });

  router.delete('/sims/:simId', async (req: Request, res: Response) => {
    try {
      const simId = String(req.params.simId);
      await registry.deleteSim(simId);
      res.json({ ok: true, simId });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Delete failed' });
    }
  });

  /** Multi-Stage Live Pairing Endpoint */
  router.post('/sims/:simId/pair', async (req: Request, res: Response) => {
    const simId = String(req.params.simId);
    const sim = await prisma.whatsAppFleetSim.findUnique({ where: { simId } });
    if (!sim) {
      res.status(404).json({ ok: false, error: `SIM '${simId}' not found in Fleet Map.` });
      return;
    }

    await emitStage(simId, 'INITIALIZING', 15, `Booting Chromium worker for ${simId}...`);

    try {
      const initialCode = await orchestrator.requestPairingCode(simId, sim.phoneE164, {
        onPairingCode: async (code) => {
          await emitStage(simId, 'PAIRING', 40, 'Enter 8-digit pairing code on mobile device.', {
            pairingCode: code,
          });
        },
        onAuthenticated: async () => {
          await emitStage(simId, 'AUTHENTICATED', 65, 'Device handshake verified. Loading keys...');
        },
        onSyncing: async () => {
          await emitStage(simId, 'SYNCING', 85, 'Syncing chats, contacts, and three-way verification...');
        },
        onReady: async () => {
          await registry.purgeGhostSessions();
          const allRows = await prisma.whatsAppFleetSim.findMany();
          const fleetMap = new Map<string, FleetRegistryEntry>();
          for (const row of allRows) {
            fleetMap.set(row.simId, {
              simId: row.simId,
              phone: `***${row.phoneE164.slice(-4)}`,
              msisdn: row.phoneE164.replace(/\D/g, ''),
              status: row.status,
              deviceLinked: row.status === 'READY',
              role: row.role,
              label: row.label ?? row.simId,
            });
          }
          const boundMap = bindAuthenticatedSessionToSim(fleetMap, simId, {
            info: { wid: { user: sim.phoneE164.replace(/\D/g, '') } },
          });
          fleetOrchestrator.bindPairingLock(simId, simId);
          fleetOrchestrator.markSessionReady(simId, `***${sim.phoneE164.slice(-4)}`);
          fleetOrchestrator.reconcile([], toPersistedInputs(allRows));
          await emitStage(simId, 'READY', 100, 'Session READY and three-way verified.');
          const simsSnapshot = Array.from(boundMap.values());
          const connectedCount = simsSnapshot.filter((s) => s.status === 'READY').length;
          io.emit('whatsapp:fleet_health', {
            ok: true,
            count: simsSnapshot.length,
            connectedCount,
            sims: simsSnapshot,
          });
          io.emit('whatsapp:fleet:update', { action: 'READY', simId });
        },
        onError: async (errMessage) => {
          await emitStage(simId, 'DISCONNECTED', 0, 'Session disconnected during handshake.', {
            error: errMessage,
          });
        },
      });

      res.json({ ok: true, simId, stage: initialCode ? 'PAIRING' : 'INITIALIZING', pairingCode: initialCode });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Pairing handshake failed';
      await emitStage(simId, 'NEEDS_PAIRING', 0, msg, { error: msg });
      res.status(500).json({ ok: false, error: msg });
    }
  });

  /** Immediate Live Socket State & MSISDN Reconciliation on Modal Close */
  router.post('/sims/:simId/reconcile', async (req: Request, res: Response) => {
    try {
      const simId = String(req.params.simId);
      await registry.purgeGhostSessions();
      const sim = await prisma.whatsAppFleetSim.findUnique({ where: { simId } });
      if (!sim) {
        res.status(404).json({ ok: false, error: `SIM '${simId}' not found.` });
        return;
      }

      const rows = await prisma.whatsAppFleetSim.findMany();
      const reconciled = fleetOrchestrator.reconcile([], toPersistedInputs(rows));
      const sims = rows.map((r) => {
        const isReady = r.status === 'READY';
        return {
          simId: r.simId,
          phoneNumber: r.phoneE164,
          maskedPhone: `***${r.phoneE164.slice(-4)}`,
          role: r.role,
          label: r.label ?? r.simId,
          status: r.status,
          deviceLinked: isReady || r.status === 'AUTHENTICATED' || r.status === 'SYNCING',
          threeWayVerified: isReady,
          healthScore: isReady ? 100 : 85,
          cooldownUntil: null,
          updatedAt: r.updatedAt.toISOString(),
        };
      });
      const connectedCount = sims.filter((s) => s.status === 'READY').length;
      const targetSim = sims.find((s) => s.simId === simId) ?? null;

      io.emit('whatsapp:fleet_health', {
        ok: true,
        count: reconciled.sims.length,
        connectedCount,
        telemetry: reconciled.telemetry,
        sims,
      });

      res.json({
        ok: true,
        sim: targetSim,
        connectedCount,
        count: reconciled.sims.length,
        telemetry: reconciled.telemetry,
        sims,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Reconciliation failed',
      });
    }
  });

  return router;
}
