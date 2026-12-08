import { Router, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../../database.js';
import { asyncHandler, AppError } from '../../middleware/errorHandler.js';
import { requirePermission } from '../../middleware/rbac.js';
import { executeCampaign, getCampaignAnalytics } from '../../services/broadcastCampaignService.js';
import { validateIdParam } from '../../utils/validate.js';
import { loadSentLedger, getTodayGstDate } from '../../services/nina/dh2Part1SentLedger.js';
import {
  diagnoseDh2Parts,
  getCampaignIdForPart,
  getDh2PartRecipients,
  resolveDh2Part,
  type Dh2PartNumber,
} from '../../services/whatsapp/dh2Diagnostics.service.js';
import { lindaMultiSimPool } from '../../services/whatsapp/LindaMultiSimPoolService.js';
import { executeLindaOutreachHelper } from '../../services/whatsapp/lindaCampaignExecutor.js';
import { isWithinDubaiQuietHours } from '../../services/whatsapp/campaignGuardrails.fp.js';
import { campaignTelemetryCollector } from '../../services/whatsapp/campaignTelemetryCollector.service.js';
import { runDh2Part7ImranSync, DH2_PART7_CAMPAIGN_ID } from '../../services/whatsapp/dh2Part7ImranSync.service.js';
import { getLearnedStyleProfile, learnStyleFromAllConversations } from '../../services/cobroke/ninaStyleLearner.service.js';
import {
  InMemoryLeadLifecycleStore,
  LeadLifecycleService,
} from '../../services/leads/leadLifecycle.service.js';
import {
  createInitialCampaignPart,
  transitionCampaignPart,
  type CampaignPartAction,
  type CampaignPartState,
} from '../../services/campaigns/campaignStateMachine.fp.js';


const router = Router();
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
    const { DH2_PART7_IMRAN_PHONE, DH2_PART7_MASTER_PHONE } = await import('../../services/whatsapp/dh2Part7ImranSync.service.js');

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
      const { NinaPartnerIntelService } = await import('../../services/cobroke/NinaPartnerIntelService.js');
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
          nextSendEtaSec: stats.mobileCount * 45,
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
    const { DH2_PART7_IMRAN_PHONE, DH2_PART7_MASTER_PHONE } = await import('../../services/whatsapp/dh2Part7ImranSync.service.js');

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

    const { NinaPartnerIntelService } = await import('../../services/cobroke/NinaPartnerIntelService.js');
    const normalized = msgs.map((m: any) => ({
      sender: m.fromMe ? DH2_PART7_MASTER_PHONE : (m.from || 'Agent Imran'),
      text: m.body || m.text || '',
    }));
    const analysis = new NinaPartnerIntelService().analyzePartnerMessages(normalized, 'Agent Imran', DH2_PART7_IMRAN_PHONE);

    const { loadSentLedger } = await import('../../services/nina/dh2Part1SentLedger.js');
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

export default router;
