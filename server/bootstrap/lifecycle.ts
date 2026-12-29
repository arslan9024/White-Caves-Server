import { createServer } from 'http';
import { Express } from 'express';
import {
  connectDatabase,
  isTransientDatabaseError,
  prisma,
  startPrismaKeepAlive,
  stopPrismaKeepAlive,
} from '../database.js';
import { connectDB } from '../lib/database.js';
import { IS_PRODUCTION, DATABASE_URL } from '../config/env.js';
import logger from '../utils/logger.js';
import { startViewingReminderCron } from '../services/ViewingReminderCron.js';
import { startFollowUpScheduler } from '../services/automation/followUpScheduler.js';
import { startRateRefresh } from '../services/currencyService.js';
import { startViewingReminderScheduler } from '../services/schedulingService.js';
import { startRERAExpiryScheduler } from '../services/compliance/reraExpiryScheduler.js';
import { startAutoRouting } from '../services/ai/leadAutoRouter.js';
import { schedulerService } from '../services/SchedulerService.js';
import { startLindaCampaignScheduler } from '../services/whatsapp/lindaCampaignService.js';
import { hydrateLindaOutreachPauseState } from '../services/whatsapp/lindaOutreachPauseState.js';
import { startDh2Part1LiveRunner } from '../services/nina/dh2Part1LiveRunner.js';
import { startOldConversationAuditScheduler } from '../services/nina/oldConversationAuditService.js';
import { startLeasingQueueScheduler } from '../services/leasing/leasingQueueWorkerService.js';
import { startLindaPairedSessionAutoReconnect } from '../services/whatsapp/lindaOutreachJobRunner.js';
import { campaignRecoveryService } from '../services/whatsapp/campaignRecovery.service.js';
import { shutdownAllWhatsAppEngines } from '../services/whatsapp/engine/whatsAppEngineRegistry.js';
import { detachLindaWorkerBridge, isIsolatedWorkerMode } from '../services/whatsapp/worker/lindaWorkerBridge.js';
import { RealtimeService } from '../websocket/realtimeService.js';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../config/env.js';
import { FleetBootOrchestratorService } from '../services/whatsapp/FleetBootOrchestrator.service.js';
import { FleetAutoRecoveryService } from '../services/whatsapp/recovery/fleetAutoRecovery.service.js';
import { resolveSessionRoots } from '../services/whatsapp/sessionPaths.service.js';
import { lindaMultiSimPool } from '../services/whatsapp/LindaMultiSimPoolService.js';
import type { Server as SocketIOServer } from 'socket.io';
import { createSocketServer, getSocketServer } from '../services/socketServer.js';
import { buildCurrentFleetEntries } from '../routes/whatsappFleetControl.fp.js';
import {
  isSovereignMasterPhone,
  normalizePhoneDigits,
} from '../services/whatsapp/fleet/fleetCanonicalIndex.fp.js';
import type { ServerRuntime } from './runtime.js';
import { PREFERRED_PORT, parsePort, listenWithPortFallback } from './listener.js';
const startServer = async (app: Express, runtime: ServerRuntime) => {
  // Bind HTTP + Socket.io port immediately so Vite proxy never hits ECONNREFUSED during DB TLS warmup
  const preferredPort = parsePort(PREFERRED_PORT);
  // Enforce canonical port (:5000 per ports.manifest.json) — fail fast unless explicitly opted in
  const allowPortFallback = process.env.ALLOW_PORT_FALLBACK === 'true';

  const httpServer = createServer(app);
  const socketServer = createSocketServer(httpServer);
  runtime.realtimeService = new RealtimeService(httpServer, {
    existingIo: socketServer.getIO() as unknown as SocketIOServer,
  });
  logger.info('SocketServer & RealtimeService initialized');

  const activePort = await listenWithPortFallback(httpServer, preferredPort, {
    enableFallback: allowPortFallback,
    maxAttempts: 20,
  });
  const host = process.env.API_URL || `http://localhost:${activePort}`;

  if (activePort !== preferredPort) {
    logger.warn(`API port fallback active: preferred ${preferredPort}, listening on ${activePort}`);
  }

  logger.info(`Server started on ${host} (${process.env.NODE_ENV || 'development'})`);
  logger.info(
    `API Base (v1): ${host}/api/v1 | Legacy: ${host}/api | Socket.io: ws://${host.replace(/^https?:\/\//, '')}`
  );

  runtime.dbInitPromise = (async () => {
    if (DATABASE_URL && /^mongodb(\+srv)?:\/\//i.test(DATABASE_URL)) {
      try {
        logger.info('Connecting to MongoDB with Mongoose...');
        await connectDB(DATABASE_URL);
        logger.info('Mongoose connected successfully');
      } catch (mongoErr: unknown) {
        const msg = mongoErr instanceof Error ? mongoErr.message : String(mongoErr);
        logger.warn(`Mongoose connection failed: ${msg}`);
      }
    } else {
      logger.warn('MongoDB URI not configured — skipping Mongoose connection in development');
    }

    try {
      await connectDatabase();
      logger.info('Prisma connected successfully');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const firstLine = message
        .split('\n')
        .map((line: string) => line.trim())
        .find(Boolean);
      logger.warn(`Database connection failed: ${firstLine ?? message}`);
      logger.warn('Server will start without Prisma — Prisma-backed API calls may return errors');
    }
  })();

  await runtime.dbInitPromise;
  runtime.dbInitPromise = null;
  startPrismaKeepAlive();

  // Start background services and non-blocking post-boot maintenance
  startFollowUpScheduler();
  startRateRefresh(); // Phase 2E: refresh exchange rates every 6h
  startViewingReminderScheduler(); // Phase 3C: viewing reminders every 15 min
  startViewingReminderCron(); // Wave 23: FCM push viewing reminders every 5 min
  startRERAExpiryScheduler(); // Phase 3D: RERA BRN expiry checks daily
  startAutoRouting(); // Phase 4A: auto-route hot leads to best agents
  schedulerService.start(); // Wave 12: cron automation engine
  await hydrateLindaOutreachPauseState();
  startLindaCampaignScheduler(); // Linda WhatsApp Campaign & Outreach engine
  startDh2Part1LiveRunner(); // AI Nina DH2 Part 1 Paced Live Dispatcher + Real-Time Google Sheets Sync
  startOldConversationAuditScheduler(); // Periodic Nina/Linda Old-Conversation Quality & Intent Audit
  startLeasingQueueScheduler(); // FollowUpQueue: viewing reminders, 90-day RERA notices & 3-touch cadence
  startLindaPairedSessionAutoReconnect(); // Restore paired Primary Master (+971505760056) LocalAuth session
  void campaignRecoveryService.recoverOnStartup(['1', '6']).catch((err: unknown) => {
    logger.warn(`[CampaignRecovery] Startup recovery failed: ${err instanceof Error ? err.message : String(err)}`);
  });

  import('../services/orchestrator/AssistantOrchestrator.js')
    .then(({ assistantOrchestrator }) => {
      assistantOrchestrator.registerLindaHandlers();
      assistantOrchestrator.registerNadiaHandlers();
      assistantOrchestrator.registerNinaHandlers();
      assistantOrchestrator.registerMaryHandlers();
      assistantOrchestrator.registerHenryHandlers();
      logger.info('AssistantOrchestrator: all 5 assistant handlers registered.');
    })
    .catch((err: unknown) => {
      logger.warn('AssistantOrchestrator init failed:', err instanceof Error ? err.message : err);
    });

  // Non-blocking background check for any legacy password hashes
  void (async () => {
    try {
      const legacyUsers = await prisma.user.findMany({
        where: { passwordHash: { startsWith: 'wc$' } },
        select: { id: true, passwordHash: true },
      });
      if (legacyUsers.length > 0) {
        const bcryptLib = await import('bcryptjs');
        const ROUNDS = 12;
        for (const user of legacyUsers) {
          const plaintext = Buffer.from(user.passwordHash!.slice(3), 'base64').toString();
          const hashed = await bcryptLib.default.hash(plaintext, ROUNDS);
          await prisma.user.update({ where: { id: user.id }, data: { passwordHash: hashed } });
        }
        logger.info(`Migrated ${legacyUsers.length} legacy password hash(es) to bcrypt`);
      }
    } catch (migrationError: unknown) {
      const msg = migrationError instanceof Error ? migrationError.message : String(migrationError);
      logger.warn(`Legacy password migration skipped: ${msg}`);
    }
  })();

  return httpServer;
};

export function startApplication(app: Express, runtime: ServerRuntime): void {
  // Start the server

  startServer(app, runtime)
    .then((s: unknown) => {
      runtime.httpServer = s as typeof runtime.httpServer;
      const fleetAutoRecovery = new FleetAutoRecoveryService({
        recoverSim: async (phoneDigits) => {
          lindaMultiSimPool.clearSimErrorCooldown(phoneDigits);
          const pool = lindaMultiSimPool as unknown as {
            reconnectSim?: (id: string) => Promise<{ status?: string }>;
          };
          const res = await pool.reconnectSim?.(phoneDigits);
          return res?.status === 'READY';
        },
        logger: {
          info: (msg) => console.info(msg),
          warn: (msg) => console.warn(msg),
        },
      });
      const fleetBoot = new FleetBootOrchestratorService({
        authDir: LINDA_SESSIONS_PATH,
        backupDir: resolveSessionRoots().backupRoot,
        listActiveSims: async () => {
          const { whatsAppFleetPersistenceService } = await import('../services/whatsapp/WhatsAppFleetPersistenceService.js');
          const seen = new Set<string>();
          const sims: Array<{ phoneDigits: string; phoneNumber: string; role: string }> = [];
          for (const acc of lindaMultiSimPool.listPoolAccounts()) {
            const phoneDigits = normalizePhoneDigits(acc.phoneNumber || acc.id) ?? acc.id;
            if (!seen.has(phoneDigits)) {
              seen.add(phoneDigits);
              sims.push({ phoneDigits, phoneNumber: acc.phoneNumber, role: acc.role });
            }
          }
          const persisted = await whatsAppFleetPersistenceService.listPersistedSessions();
          for (const s of persisted) {
            const rawDigits = (s as { phoneDigits?: string | null }).phoneDigits ?? '';
            if (!rawDigits || seen.has(rawDigits)) continue;
            seen.add(rawDigits);
            sims.push({
              phoneDigits: rawDigits,
              phoneNumber: `+${rawDigits}`,
              role: isSovereignMasterPhone(rawDigits) ? 'master' : 'servant',
            });
          }
          return sims;
        },
        connectSim: async (sim: { phoneDigits: string; phoneNumber?: string }) => {
          lindaMultiSimPool.clearSimErrorCooldown(sim.phoneDigits);
          const pool = lindaMultiSimPool as unknown as {
            reconnectSim?: (id: string) => Promise<{ status?: string }>;
          };
          const res = await pool.reconnectSim?.(sim.phoneNumber || sim.phoneDigits);
          if (res?.status === 'READY') return 'READY';
          fleetAutoRecovery.onFaultEvent(sim.phoneNumber || sim.phoneDigits, 'LOCK_CONFLICT');
          return 'NEEDS_PAIRING';
        },
        emitSocketEvent: (event, payload) => {
          try {
            getSocketServer()?.emitToAdminFleet(event, payload);
          } catch {
            // Socket server optional
          }
        },
        enableWatchdog: true,
      } as ConstructorParameters<typeof FleetBootOrchestratorService>[0]);
      void fleetBoot.bootAllFleetSimsOnStartup().catch((bootErr: unknown) => {
        logger.warn('[FleetBoot] Startup boot failed', {
          error: bootErr instanceof Error ? bootErr.message : String(bootErr),
        });
      });

      const sanctumPulseTimer = setInterval(() => {
        try {
          getSocketServer()?.getIO()?.emit?.('md:sanctum:pulse', {
            timestamp: new Date().toISOString(),
            watchdogStatus: 'ACTIVE',
            uptimeSeconds: Math.floor(process.uptime()),
          });
        } catch {
          // Socket server optional
        }
      }, 3000);
      sanctumPulseTimer.unref();
    })
    .catch((err: unknown) => {
      logger.error('Failed to start server', {
        error: err instanceof Error ? err.message : String(err),
      });
      process.exit(1);
    });

  // FIX 05 (AEGIS): Process handlers — absorb transient DB/network drops so Cloudflared never hits connectex
  process.on('unhandledRejection', (reason: unknown) => {
    const msg = reason instanceof Error ? reason.message : String(reason);
    logger.error('Unhandled Rejection', { reason: msg });
    if (isTransientDatabaseError(reason)) {
      logger.warn('Transient DB/network rejection absorbed — keeping :5000 origin alive');
      void prisma.$connect().catch(() => {});
      return;
    }
    if (IS_PRODUCTION) {
      logger.warn('Non-fatal unhandledRejection logged in production — preserving origin uptime');
    }
  });

  process.on('uncaughtException', (error: Error) => {
    logger.error('Uncaught Exception', { error: error?.message || error });
    if (isTransientDatabaseError(error)) {
      logger.warn('Transient DB/network exception absorbed — keeping :5000 origin alive');
      void prisma.$connect().catch(() => {});
      return;
    }
    if (IS_PRODUCTION) {
      stopPrismaKeepAlive();
      prisma.$disconnect().finally(() => process.exit(1));
    }
  });

  // Graceful shutdown
  let shuttingDown = false;
  const gracefulShutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received — shutting down gracefully`);
    // 1. Stop accepting new connections
    if (runtime.realtimeService) {
      runtime.realtimeService.stop();
      runtime.realtimeService = null;
      logger.info('RealtimeService stopped');
    }
    if (runtime.httpServer) {
      runtime.httpServer.close(() => {
        logger.info('HTTP server closed — no new connections');
      });
      runtime.httpServer.closeAllConnections?.();
    }
    // 2. Preserve isolated WhatsApp session daemon across nodemon restarts, or
    // cleanly flush Chromium IndexedDB/LocalStorage via client.destroy() in-process.
    if (isIsolatedWorkerMode()) {
      detachLindaWorkerBridge();
    } else {
      await shutdownAllWhatsAppEngines(8_000);
      try {
        const { lindaMultiSimPool } = await import('../services/whatsapp/LindaMultiSimPoolService.js');
        const { persistCanonicalReadySnapshot } = await import('../services/whatsapp/engine/pairingReadyBackup.js');
        const accounts = lindaMultiSimPool.listPoolAccounts();
        for (const acc of accounts) {
          if (acc?.id && acc.isConnected) {
            persistCanonicalReadySnapshot(acc.id);
          }
        }
      } catch (snapErr) {
        logger.warn('Graceful shutdown session snapshot skipped', snapErr);
      }
    }
    // 3. Allow in-flight requests to finish.
    // In production keep a longer drain window; in dev/test keep shutdown fast
    // so nodemon restarts do not race and re-bind errors (EADDRINUSE) are avoided.
    const shutdownDrainMs = IS_PRODUCTION ? 10_000 : 500;
    await new Promise<void>((resolve) => setTimeout(resolve, shutdownDrainMs));
    // 4. Disconnect Redis / CacheService
    try {
      const { default: cacheService } = await import('../services/CacheService.js');
      await cacheService.disconnect();
      logger.info('Redis/CacheService disconnected');
    } catch { /* cache may not be initialized */ }
    // 5. Disconnect database
    await prisma.$disconnect();
    logger.info('Database disconnected — exiting');
    process.exit(0);
  };
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.once('SIGUSR2', async () => {
    await gracefulShutdown('SIGUSR2');
    process.kill(process.pid, 'SIGUSR2');
  });
}
