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
import { dh2LeadLifecycleService } from './dh2StyleAndLifecycle.routes.js';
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

// ─── GET /api/campaigns/dh2/live-leads — Recent & active DH2 lead dispatches ─
router.get(
  '/dh2/live-leads',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const partFilter = String(req.query.part || 'ALL').trim().toUpperCase();
    const statusFilter = String(req.query.status || 'ALL').trim().toLowerCase();
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);

    const ledger = loadSentLedger();
    let entries = [...ledger.entries].reverse();

    if (partFilter !== 'ALL') {
      const normalizedPart = resolveDh2Part(partFilter);
      entries = entries.filter((e: any) =>
        normalizedPart === '1'
          ? !String(e.partId || '').includes('part-') || String(e.partId || '').includes('part-1')
          : String(e.partId || '').includes(`part-${normalizedPart}`)
      );
    }

    if (statusFilter !== 'ALL') {
      entries = entries.filter((e) => e.status === statusFilter);
    }

    const total = entries.length;
    const leads = entries.slice(0, limit).map((e: any) => ({
      phone: e.recipientPhone || e.phoneDigits,
      ownerName: e.ownerName || 'Property Owner',
      cluster: e.cluster || 'DAMAC Hills 2',
      stage: e.stage || 'OUTREACH',
      senderSimPhone: e.senderSim || null,
      status: e.status,
      timestampIso: e.timestampIso,
      dateGst: e.dateGst,
      reason: e.error || null,
      partId: e.partId || 'part-1-discovery-greeting',
    }));

    res.status(200).json({
      success: true,
      data: {
        leads,
        total,
        updatedAt: ledger.updatedAt,
      },
    });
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

    const telemetryKey = campaignTelemetryCollector.resolvePartKey(part);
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
            status: 'STALLED',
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

export default router;
