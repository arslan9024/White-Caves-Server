/**
 * Broadcast Campaigns API Routes — Wave 38 (REQ-WA-005)
 *
 * Endpoints:
 * - GET    /api/campaigns — List campaigns
 * - POST   /api/campaigns — Create new campaign
 * - GET    /api/campaigns/:id — Get campaign detail
 * - POST   /api/campaigns/:id/execute — Execute campaign broadcast
 * - GET    /api/campaigns/:id/analytics — Get campaign analytics & funnel metrics
 */

import { Router, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../database.js';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { requirePermission } from '../middleware/rbac.js';
import { executeCampaign, getCampaignAnalytics } from '../services/broadcastCampaignService.js';
import { validateIdParam } from '../utils/validate.js';
import { loadSentLedger, getTodayGstDate } from '../services/nina/dh2Part1SentLedger.js';
import {
  diagnoseDh2Parts,
  getCampaignIdForPart,
  getDh2PartRecipients,
  resolveDh2Part,
  type Dh2PartNumber,
} from '../services/whatsapp/dh2Diagnostics.service.js';
import { lindaMultiSimPool } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { executeLindaOutreachHelper } from '../services/whatsapp/lindaCampaignExecutor.js';
import { isWithinDubaiQuietHours } from '../services/whatsapp/campaignGuardrails.fp.js';
import { campaignTelemetryCollector } from '../services/whatsapp/campaignTelemetryCollector.service.js';
import { runDh2Part7ImranSync, DH2_PART7_CAMPAIGN_ID } from '../services/whatsapp/dh2Part7ImranSync.service.js';
import { getLearnedStyleProfile, learnStyleFromAllConversations } from '../services/cobroke/ninaStyleLearner.service.js';
import {
  InMemoryLeadLifecycleStore,
  LeadLifecycleService,
} from '../services/leads/leadLifecycle.service.js';
import {
  createInitialCampaignPart,
  transitionCampaignPart,
  type CampaignPartAction,
  type CampaignPartState,
} from '../services/campaigns/campaignStateMachine.fp.js';

const dh2LifecycleStore = new InMemoryLeadLifecycleStore();
const dh2LeadLifecycleService = new LeadLifecycleService(dh2LifecycleStore, {
  isPart9Running: () => campaignTelemetryCollector.getSnapshot().parts.part9?.status === 'RUNNING',
  isGloballyPaused: () => process.env.LINDA_OUTREACH_PAUSED !== 'false',
  enqueueOrSendPart9: async (_leadId, phone) => {
    if (isWithinDubaiQuietHours()) {
      return { dispatched: false, queued: true };
    }
    await executeLindaOutreachHelper(lindaMultiSimPool, {
      recipients: [{ phone }],
      campaignId: getCampaignIdForPart('9'),
      dryRun: false,
      overrideQuietHours: false,
    });
    return { dispatched: true, queued: false };
  },
});

const router = Router();

// ─── GET /api/campaigns — List campaigns ──────────────────────────────────
router.get(
  '/',
  requirePermission('manage_marketing'),
  asyncHandler(async (_req: Request, res: Response) => {
    const campaigns = await prisma.campaign.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    res.status(200).json({
      success: true,
      data: campaigns,
    });
  })
);

// ─── POST /api/campaigns — Create new campaign ───────────────────────────
router.post(
  '/',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const { name, templateName, templateLanguage, templateVars, audienceFilter, scheduledAt } = req.body as {
      name: string;
      templateName: string;
      templateLanguage?: string;
      templateVars?: Record<string, unknown>;
      audienceFilter?: Record<string, unknown>;
      scheduledAt?: string;
    };

    if (!name || !templateName) {
      throw new AppError('name and templateName are required', 400);
    }

    const campaign = await prisma.campaign.create({
      data: {
        name: name.trim(),
        templateName: templateName.trim(),
        templateLanguage: templateLanguage || 'en',
        templateVars: templateVars ? (templateVars as Prisma.InputJsonObject) : undefined,
        audienceFilter: audienceFilter ? (audienceFilter as Prisma.InputJsonObject) : undefined,
        scheduledAt: scheduledAt ? new Date(scheduledAt) : null,
        createdById: req.user?.id || null,
        status: scheduledAt ? 'scheduled' : 'draft',
      },
    });

    res.status(201).json({
      success: true,
      data: campaign,
    });
  })
);

// ─── GET /api/campaigns/dh2/diagnose?parts=1,6 — Unified DH2 Diagnose ───
router.get(
  '/dh2/diagnose',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const rawParts = String(req.query.parts || '1,6,7')
      .split(',')
      .map((p: any) => resolveDh2Part(p))
      .filter((v: any, i: any, a: any) => a.indexOf(v) === i) as Dh2PartNumber[];

    const data = await diagnoseDh2Parts(rawParts.length ? rawParts : ['1', '6', '7']);
    res.status(200).json({ success: true, data });
  })
);

// ─── POST /api/campaigns/dh2/:part/retry-failed — Retry failed DH2 Part ──
router.post(
  '/dh2/:part/retry-failed',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const part = resolveDh2Part(String(req.params.part || '1'));
    const { dryRun = false, overrideQuietHours = true, limit = 20 } = (req.body || {}) as {
      dryRun?: boolean;
      overrideQuietHours?: boolean;
      limit?: number;
    };

    const recipients = getDh2PartRecipients(part, 'retry-failed', limit);
    if (!dryRun && recipients.length > 0) {
      void executeLindaOutreachHelper(lindaMultiSimPool, {
        recipients,
        dryRun: false,
        overrideQuietHours: Boolean(overrideQuietHours),
        campaignId: getCampaignIdForPart(part),
      })
        .then((result) => {
          campaignTelemetryCollector.updatePart(telemetryKey, {
            status: 'COMPLETED',
            sent: (result as { sentCount?: number })?.sentCount ?? recipients.length,
          });
        })
        .catch((err) => {
          campaignTelemetryCollector.updatePart(telemetryKey, {
            status: 'FAILED',
            lastError: err instanceof Error ? err.message : String(err),
          });
        });

      res.status(202).json({
        success: true,
        data: {
          part,
          dryRun: false,
          mode: 'BACKGROUND_ASYNC',
          queued: recipients.length,
          status: 'RUNNING',
        },
      });
      return;
    }

    const result = await executeLindaOutreachHelper(lindaMultiSimPool, {
      recipients,
      dryRun: Boolean(dryRun),
      overrideQuietHours: Boolean(overrideQuietHours),
      campaignId: getCampaignIdForPart(part),
    });

    res.status(200).json({ success: true, data: { part, dryRun: Boolean(dryRun), ...result } });
  })
);

// ─── POST /api/campaigns/dh2/:part/pause — Pause DH2 Part ────────────────
router.post(
  '/dh2/:part/pause',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const part = resolveDh2Part(String(req.params.part || '1'));
    const telemetryKey = campaignTelemetryCollector.resolvePartKey(part);
    campaignTelemetryCollector.updatePart(telemetryKey, { status: 'PAUSED' });

    res.status(200).json({
      success: true,
      data: {
        part,
        campaignId: getCampaignIdForPart(part),
        status: 'PAUSED',
      },
    });
  })
);

// ─── POST /api/campaigns/dh2/:part/resume — Resume DH2 Part ──────────────
router.post(
  '/dh2/:part/resume',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const part = resolveDh2Part(String(req.params.part || '1'));
    const telemetryKey = campaignTelemetryCollector.resolvePartKey(part);
    const { dryRun = false, overrideQuietHours = true, limit = 50 } = (req.body || {}) as {
      dryRun?: boolean;
      overrideQuietHours?: boolean;
      limit?: number;
    };

    if (!dryRun) {
      process.env.LINDA_OUTREACH_PAUSED = 'false';
    }
    campaignTelemetryCollector.updatePart(telemetryKey, { status: 'RUNNING' });

    let recipients = getDh2PartRecipients(part, 'resume', limit);
    if (part === '1') {
      const { syncDh2PmsAndTenancyContacts } = await import(
        '../services/whatsapp/dh2PmsCampaignSync.js'
      );
      const sync = await syncDh2PmsAndTenancyContacts();
      let upsertedCount = 0;
      let matchedCount = 0;

      const mongooseMod = await import('mongoose');
      if (mongooseMod.default.connection.readyState === 1 && sync.landlords.length > 0) {
        const LeadModel = (await import('../models/Lead.js')).default;
        const BATCH_SIZE = 1000;
        for (let i = 0; i < sync.landlords.length; i += BATCH_SIZE) {
          const batch = sync.landlords.slice(i, i + BATCH_SIZE);
          const ops = batch.map((c) => ({
            updateOne: {
              filter: { phone: c.e164 },
              update: {
                $setOnInsert: {
                  name: c.name || 'DH2 Owner',
                  phone: c.e164,
                  source: 'whatsapp' as const,
                  status: 'new' as const,
                  stage: 'inquiry' as const,
                  preferredLocations: [c.cluster || 'DAMAC Hills 2'],
                  tags: ['dh2-part1', 'ice-cold', 'dh2-owner'],
                  isActive: true,
                },
              },
              upsert: true,
            },
          }));
          const bulkRes = await LeadModel.bulkWrite(ops, { ordered: false });
          upsertedCount += bulkRes.upsertedCount ?? 0;
          matchedCount += bulkRes.matchedCount ?? 0;
        }
      }

      campaignTelemetryCollector.updatePart('part1', {
        status: 'COMPLETED',
        queued: sync.landlords.length,
      });
      res.status(200).json({
        success: true,
        data: {
          part,
          mode: 'SHEET_TO_MONGODB_SYNC',
          iceColdLeadsCount: sync.landlords.length,
          totalCount: sync.landlords.length,
          upsertedCount,
          matchedCount,
          skippedInvalid: sync.skippedInvalid,
          status: 'COMPLETED',
        },
      });
      return;
    }
    if (part === '7' && recipients.length === 0) {
      const part7Result = await runDh2Part7ImranSync({
        dryRun: Boolean(dryRun),
        overrideQuietHours: Boolean(overrideQuietHours),
        limit: Math.max(Number(limit) || 500, 500),
      });
      res.status(200).json({ success: true, data: { part, dryRun: Boolean(dryRun), ...part7Result } });
      return;
    }

    if (part === '8' && recipients.length === 0) {
      const { DH2_PART7_IMRAN_PHONE, DH2_PART7_MASTER_PHONE } = await import(
        '../services/whatsapp/dh2Part7ImranSync.service.js'
      );
      const masterSim = lindaMultiSimPool
        .listPoolAccounts()
        .find((a) => a.phoneNumber === DH2_PART7_MASTER_PHONE || a.phoneNumber?.includes('589969886'));
      if (masterSim && masterSim.isConnected) {
        const masterEngine = lindaMultiSimPool.getEngineForAccount(masterSim);
        const allMsgs = await masterEngine.getConversationHistory(DH2_PART7_IMRAN_PHONE, 5000);
        const { NinaPartnerIntelService } = await import('../services/cobroke/NinaPartnerIntelService.js');
        const normalized = allMsgs.map((m: any) => ({
          sender: m.fromMe ? DH2_PART7_MASTER_PHONE : m.from || 'Agent Imran',
          text: m.body || m.text || '',
          timestamp: m.timestamp || new Date().toISOString(),
        }));
        const analysis = new NinaPartnerIntelService().analyzePartnerMessages(
          normalized,
          'Agent Imran',
          DH2_PART7_IMRAN_PHONE
        );
        const maxSend = Math.max(1, Math.min(500, Number(limit) || 50));
        recipients = analysis.extractedLeads
          .filter((l) => Boolean(l.phoneE164))
          .slice(0, maxSend)
          .map((l) => ({
            phone: String(l.phoneE164),
            ownerName: l.ownerName || 'Property Owner',
            cluster: l.cluster || 'DAMAC Hills 2',
          }));
        campaignTelemetryCollector.updatePart('part8', {
          status: 'RUNNING',
          queued: recipients.length,
        });
      }
    }

    if (!dryRun && recipients.length > 0) {
      void executeLindaOutreachHelper(lindaMultiSimPool, {
        recipients,
        dryRun: false,
        overrideQuietHours: Boolean(overrideQuietHours),
        campaignId: getCampaignIdForPart(part),
      })
        .then((result) => {
          campaignTelemetryCollector.updatePart(telemetryKey, {
            status: 'COMPLETED',
            sent: (result as { sentCount?: number })?.sentCount ?? recipients.length,
          });
        })
        .catch((err) => {
          campaignTelemetryCollector.updatePart(telemetryKey, {
            status: 'FAILED',
            lastError: err instanceof Error ? err.message : String(err),
          });
        });

      res.status(202).json({
        success: true,
        data: {
          part,
          dryRun: false,
          mode: 'BACKGROUND_ASYNC',
          queued: recipients.length,
          status: 'RUNNING',
        },
      });
      return;
    }

    const result = await executeLindaOutreachHelper(lindaMultiSimPool, {
      recipients,
      dryRun: Boolean(dryRun),
      overrideQuietHours: Boolean(overrideQuietHours),
      campaignId: getCampaignIdForPart(part),
    });

    res.status(200).json({ success: true, data: { part, dryRun: Boolean(dryRun), ...result } });
  })
);

// ─── POST /api/campaigns/dh2/:part/pause — Pause DH2 Part ────────────────
router.post(
  '/dh2/:part/pause',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const part = resolveDh2Part(String(req.params.part || '1'));
    const telemetryKey = campaignTelemetryCollector.resolvePartKey(part);
    campaignTelemetryCollector.updatePart(telemetryKey, { status: 'PAUSED' });

    res.status(200).json({
      success: true,
      data: {
        part,
        campaignId: getCampaignIdForPart(part),
        status: 'PAUSED',
      },
    });
  })
);

// ─── POST /api/campaigns/:id/parts/:partId/transition — 7-State Part Transition ─
router.post(
  '/:id/parts/:partId/transition',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const campaignId = String(req.params.id || '');
    const partNumber = Number(req.params.partId || 1);
    const { action, currentState = 'DRAFT', area = 'DAMAC Hills 2', reason } = (req.body || {}) as {
      action?: CampaignPartAction['type'];
      currentState?: CampaignPartState;
      area?: string;
      reason?: string;
    };

    if (!action) {
      throw new AppError('action is required', 400);
    }

    const baseCtx = createInitialCampaignPart({ campaignId, area, partNumber });
    const ctx = { ...baseCtx, state: currentState };
    const result = transitionCampaignPart(ctx, { type: action, reason: reason || 'MANUAL' } as CampaignPartAction);
    if (!result.ok) {
      throw new AppError(result.error, 409);
    }

    res.status(200).json({ success: true, data: result });
  })
);

// ─── POST /api/campaigns/dh2/webhooks/read-receipt — Lead Lifecycle Hook ─
router.post(
  '/dh2/webhooks/read-receipt',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const { leadId, phone, eventType, webhookMessageId } = (req.body || {}) as {
      leadId?: string;
      phone?: string;
      eventType?: 'WHATSAPP_READ_RECEIPT' | 'DELIVERED_24H_FALLBACK';
      webhookMessageId?: string;
    };
    if (!leadId || !phone || (eventType !== 'WHATSAPP_READ_RECEIPT' && eventType !== 'DELIVERED_24H_FALLBACK')) {
      throw new AppError('leadId, phone, and valid eventType are required', 400);
    }
    const result = await dh2LeadLifecycleService.handleWhatsAppReadOrFallback({
      leadId,
      phone,
      eventType,
      webhookMessageId,
    });
    res.status(200).json({ success: true, data: result });
  })
);

// ─── POST /api/campaigns/dh2/part7/analyze-and-dispatch — Imran & Master ─
router.post(
  '/dh2/part7/analyze-and-dispatch',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const { messages, dryRun = false, overrideQuietHours = false, limit = 50, speedPreset = 'balanced' } = (req.body || {}) as {
      messages?: Array<{ sender?: string; text: string; timestamp?: string }>;
      dryRun?: boolean;
      overrideQuietHours?: boolean;
      limit?: number;
      speedPreset?: 'safe' | 'balanced' | 'fast';
    };
    const data = await runDh2Part7ImranSync({ messages, dryRun, overrideQuietHours, limit, speedPreset });
    res.status(200).json({ success: true, data });
  })
);

// ─── GET /api/campaigns/dh2/part7/imran-count — Count messages on Master SIM ─
router.get(
  '/dh2/part7/imran-count',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const limit = Math.min(Number(req.query.limit) || 500, 2000);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const { DH2_PART7_IMRAN_PHONE, DH2_PART7_MASTER_PHONE } = await import('../services/whatsapp/dh2Part7ImranSync.service.js');

    const masterSim = lindaMultiSimPool
      .listPoolAccounts()
      .find(a => a.phoneNumber === DH2_PART7_MASTER_PHONE || a.phoneNumber?.includes('589969886'));

    if (!masterSim || !masterSim.isConnected) {
      res.status(200).json({
        success: false,
        data: {
          masterPhone: DH2_PART7_MASTER_PHONE,
          imranPhone: DH2_PART7_IMRAN_PHONE,
          connected: false,
          totalMessages: 0,
          inboundCount: 0,
          outboundCount: 0,
          error: 'Master SIM (+971589969886) is not connected',
        },
      });
      return;
    }

    const masterEngine = lindaMultiSimPool.getEngineForAccount(masterSim);
    try {
      const fetchLimit = Math.min(limit + offset, 5000);
      const allMsgs = await masterEngine.getConversationHistory(DH2_PART7_IMRAN_PHONE, fetchLimit);
      const msgs = offset > 0
        ? allMsgs.slice(Math.max(0, allMsgs.length - offset - limit), Math.max(0, allMsgs.length - offset))
        : allMsgs.slice(-limit);
      const { NinaPartnerIntelService } = await import('../services/cobroke/NinaPartnerIntelService.js');
      const stats = new NinaPartnerIntelService().summarizeConversationStats(
        msgs as Array<{ fromMe?: boolean; sender?: string; text?: string; body?: string }>,
        'Agent Imran',
        DH2_PART7_IMRAN_PHONE
      );
      const nextSendEta = stats.mobileCount > 0 ? new Date(Date.now() + stats.mobileCount * 45_000).toISOString() : null;
      if (stats.mobileCount > 0) {
        campaignTelemetryCollector.updatePart('part7', {
          status: 'IDLE',
          queued: stats.mobileCount,
          nextSendEta,
        });
      }
      res.status(200).json({
        success: true,
        data: {
          masterPhone: DH2_PART7_MASTER_PHONE,
          imranPhone: DH2_PART7_IMRAN_PHONE,
          connected: true,
          limit,
          offset,
          ...stats,
          nextSendEta,
          error: null,
        },
      });
    } catch (err: any) {
      res.status(200).json({
        success: false,
        data: {
          masterPhone: DH2_PART7_MASTER_PHONE,
          imranPhone: DH2_PART7_IMRAN_PHONE,
          connected: true,
          totalMessages: 0,
          inboundCount: 0,
          outboundCount: 0,
          error: err?.message || String(err),
        },
      });
    }
  })
);

// ─── GET /api/campaigns/dh2/part7/leads — List extracted Part 7 leads ─────
router.get(
  '/dh2/part7/leads',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const limit = Math.min(Number(req.query.limit) || 500, 2000);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const { DH2_PART7_IMRAN_PHONE, DH2_PART7_MASTER_PHONE } = await import('../services/whatsapp/dh2Part7ImranSync.service.js');

    const masterSim = lindaMultiSimPool
      .listPoolAccounts()
      .find(a => a.phoneNumber === DH2_PART7_MASTER_PHONE || a.phoneNumber?.includes('589969886'));

    if (!masterSim || !masterSim.isConnected) {
      res.status(200).json({ success: false, data: { leads: [], error: 'Master SIM (+971589969886) is not connected' } });
      return;
    }

    const masterEngine = lindaMultiSimPool.getEngineForAccount(masterSim);
    const fetchLimit = Math.min(limit + offset, 5000);
    const allMsgs = await masterEngine.getConversationHistory(DH2_PART7_IMRAN_PHONE, fetchLimit);
    const msgs = offset > 0
      ? allMsgs.slice(Math.max(0, allMsgs.length - offset - limit), Math.max(0, allMsgs.length - offset))
      : allMsgs.slice(-limit);

    const { NinaPartnerIntelService } = await import('../services/cobroke/NinaPartnerIntelService.js');
    const normalized = msgs.map((m: any) => ({
      sender: m.fromMe ? DH2_PART7_MASTER_PHONE : (m.from || 'Agent Imran'),
      text: m.body || m.text || '',
    }));
    const analysis = new NinaPartnerIntelService().analyzePartnerMessages(normalized, 'Agent Imran', DH2_PART7_IMRAN_PHONE);

    const { loadSentLedger } = await import('../services/nina/dh2Part1SentLedger.js');
    const ledger = loadSentLedger();
    const ledgerByPhone = new Map<string, any>();
    for (const entry of ledger.entries as any[]) {
      const key = String(entry.phone || entry.phoneE164 || '').replace(/\D/g, '');
      if (key) ledgerByPhone.set(key, entry);
    }

    const connectedHunterSims = lindaMultiSimPool
      .listPoolAccounts()
      .filter((a: any) => a.isConnected && a.phoneNumber);

    let queuedIdx = 0;
    const baseNow = Date.now();
    const leads = analysis.extractedLeads.map(l => {
      const phoneDigits = String(l.phoneE164 || '').replace(/\D/g, '');
      const ledgerEntry = phoneDigits ? ledgerByPhone.get(phoneDigits) : undefined;
      const status: 'QUEUED' | 'SUCCESS' | 'FAILED' =
        ledgerEntry?.status === 'sent'
          ? 'SUCCESS'
          : ledgerEntry?.status === 'failed'
            ? 'FAILED'
            : 'QUEUED';
      const assignedSim =
        connectedHunterSims.length > 0
          ? connectedHunterSims[queuedIdx % connectedHunterSims.length]?.phoneNumber ?? null
          : null;
      const senderSimPhone: string | null =
        ledgerEntry?.senderSimPhone || ledgerEntry?.simPhone || assignedSim || null;
      const scheduledAt =
        status === 'QUEUED'
          ? new Date(baseNow + queuedIdx * 35_000).toISOString()
          : null;
      if (status === 'QUEUED') queuedIdx += 1;

      return {
        phone: l.phoneE164 || null,
        email: l.email || null,
        ownerName: l.ownerName || 'Property Owner',
        cluster: l.cluster || 'DAMAC Hills 2',
        leadType: l.type || 'LANDLORD',
        senderSimPhone,
        scheduledAt,
        nextSendEta: scheduledAt,
        status,
        lastError: ledgerEntry?.error || null,
        sentAt: ledgerEntry?.sentAt || ledgerEntry?.timestamp || null,
      };
    });

    const queuedCount = leads.filter(l => l.status === 'QUEUED').length;
    const sentCount = leads.filter(l => l.status === 'SUCCESS').length;
    const failedCount = leads.filter(l => l.status === 'FAILED').length;
    campaignTelemetryCollector.updatePart('part7', {
      queued: queuedCount,
      sent: sentCount,
      failed: failedCount,
    });

    res.status(200).json({ success: true, data: { total: leads.length, leads } });
  })
);

// ─── GET /api/campaigns/dh2/part7/nina-style — Read Nina learned style ──
router.get(
  '/dh2/part7/nina-style',
  requirePermission('manage_marketing'),
  asyncHandler(async (_req: Request, res: Response) => {
    const profile = getLearnedStyleProfile();
    res.status(200).json({ success: true, data: profile });
  })
);

// ─── POST /api/campaigns/dh2/part7/nina-style/refresh — Refresh Nina style ─
router.post(
  '/dh2/part7/nina-style/refresh',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const limit = Number(req.body?.limit) || 2000;
    const profile = await learnStyleFromAllConversations(prisma, { limit, persist: true });
    res.status(200).json({ success: true, data: profile });
  })
);

// ─── GET /api/campaigns/dh2/part7/metrics — Part 7 conversion & SIM health ─
router.get(
  '/dh2/part7/metrics',
  requirePermission('manage_marketing'),
  asyncHandler(async (_req: Request, res: Response) => {
    const snapshot = campaignTelemetryCollector.getSnapshot();
    const part7 = snapshot.parts?.part7 ?? { sent: 0, delivered: 0, replied: 0, failed: 0, queued: 0, status: 'IDLE' };

    let coldCount = 0;
    let warmCount = 0;
    let hotCount = 0;
    try {
      const leads = await prisma.lead.groupBy({
        by: ['temperature'],
        where: {
          OR: [
            { source: { contains: 'part7', mode: 'insensitive' } },
            { source: { contains: 'imran', mode: 'insensitive' } },
            { notes: { contains: DH2_PART7_CAMPAIGN_ID } },
          ],
        },
        _count: { _all: true },
      });
      for (const row of leads) {
        const temp = String(row.temperature || '').toUpperCase();
        if (temp === 'COLD') coldCount += row._count._all;
        else if (temp === 'WARM') warmCount += row._count._all;
        else if (temp === 'HOT') hotCount += row._count._all;
      }
    } catch {
      // non-fatal if DB unavailable
    }

    const accounts = lindaMultiSimPool.listPoolAccounts();
    const connectedSims = accounts.filter((a: any) => a.isConnected);
    const replyRate = part7.sent > 0 ? Number(((part7.replied / part7.sent) * 100).toFixed(1)) : 0;

    res.status(200).json({
      success: true,
      data: {
        campaignId: DH2_PART7_CAMPAIGN_ID,
        status: part7.status,
        funnel: {
          cold: coldCount,
          warm: warmCount,
          hot: hotCount,
        },
        dispatch: {
          sent: part7.sent,
          delivered: part7.delivered,
          replied: part7.replied,
          failed: part7.failed,
          queued: part7.queued,
          replyRate,
        },
        hunterSimHealth: {
          connectedCount: connectedSims.length,
          totalCount: accounts.length,
          sims: accounts.map((a: any) => ({
            phoneNumber: a.phoneNumber,
            isConnected: Boolean(a.isConnected),
            label: a.label || a.name || a.phoneNumber,
          })),
        },
        ninaStyleUpdatedAt: getLearnedStyleProfile().updatedAt,
      },
    });
  })
);

// ─── GET /api/campaigns/dh2/part1/diagnose — Diagnose DH2 Part 1 pipeline ─
router.get(
  '/dh2/part1/diagnose',
  requirePermission('manage_marketing'),
  asyncHandler(async (_req: Request, res: Response) => {
    const ledger = loadSentLedger();
    const todayGst = getTodayGstDate();
    const todayEntries = ledger.entries.filter((e: any) => e.dateGst === todayGst);
    const failedEntries = ledger.entries.filter((e: any) => e.status !== 'sent');
    const accounts = lindaMultiSimPool.listPoolAccounts();
    const connectedSims = accounts.filter((a: any) => a.isConnected).map((a: any) => a.phoneNumber);

    res.status(200).json({
      success: true,
      data: {
        campaignId: 'camp-damac-hills-2',
        partId: 'part-1-discovery-greeting',
        todayGst,
        withinDubaiQuietHours: isWithinDubaiQuietHours(),
        globalOutreachPaused: process.env.LINDA_OUTREACH_PAUSED !== 'false',
        connectedSimsCount: connectedSims.length,
        totalSimsCount: accounts.length,
        totalLedgerEntries: ledger.entries.length,
        todaySentCount: todayEntries.filter((e: any) => e.status === 'sent').length,
        todayFailedCount: todayEntries.filter((e: any) => e.status !== 'sent').length,
        totalFailedCount: failedEntries.length,
        recentFailures: failedEntries.slice(-10),
      },
    });
  })
);

// ─── POST /api/campaigns/dh2/part1/retry-failed — Retry failed DH2 Part 1 ──
router.post(
  '/dh2/part1/retry-failed',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const { dryRun = false, overrideQuietHours = true, limit = 20 } = (req.body || {}) as {
      dryRun?: boolean;
      overrideQuietHours?: boolean;
      limit?: number;
    };

    const ledger = loadSentLedger();
    const failedRecipients = ledger.entries
      .filter((e: any) => e.status !== 'sent')
      .slice(0, Math.max(1, Math.min(100, Number(limit) || 20)))
      .map((e: any) => ({
        phone: e.recipientPhone || e.phone || '',
        ownerName: e.ownerName,
        cluster: e.cluster,
        unitRef: e.unit || e.unitRef,
      }))
      .filter((r: { phone: string }) => Boolean(r.phone));

    const result = await executeLindaOutreachHelper(lindaMultiSimPool, {
      recipients: failedRecipients,
      dryRun: Boolean(dryRun),
      overrideQuietHours: Boolean(overrideQuietHours),
      campaignId: 'camp-damac-hills-2',
    });

    res.status(200).json({
      success: true,
      data: result,
    });
  })
);

// ─── GET /api/campaigns/:id — Get campaign detail ────────────────────────
router.get(
  '/:id',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params as Record<string, string>;
    validateIdParam(id, 'Campaign ID');

    const campaign = await prisma.campaign.findUnique({
      where: { id },
      include: {
        recipients: {
          take: 100,
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!campaign) {
      throw new AppError('Campaign not found', 404);
    }

    res.status(200).json({
      success: true,
      data: campaign,
    });
  })
);

// ─── POST /api/campaigns/:id/execute — Execute campaign broadcast ───────
router.post(
  '/:id/execute',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params as Record<string, string>;
    validateIdParam(id, 'Campaign ID');

    const result = await executeCampaign(id);

    res.status(200).json({
      success: true,
      data: result,
    });
  })
);

// ─── GET /api/campaigns/:id/analytics — Get campaign analytics ───────────
router.get(
  '/:id/analytics',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params as Record<string, string>;
    validateIdParam(id, 'Campaign ID');

    const analytics = await getCampaignAnalytics(id);

    res.status(200).json({
      success: true,
      data: analytics,
    });
  })
);

export default router;
