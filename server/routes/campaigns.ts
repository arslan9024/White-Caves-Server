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
import { evaluateCampaignDryRun } from '../services/whatsapp/fleet/fleetPacingProbation.fp.js';
import { fleetProbationService } from '../services/whatsapp/fleet/fleetProbation.service.js';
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

import dh2PartControlRouter from './campaigns/dh2PartControl.routes.js';
import dh2PartStartRouter from './campaigns/dh2PartStart.routes.js';
import dh2Part7Router from './campaigns/dh2Part7.routes.js';
import dh2StyleAndLifecycleRouter from './campaigns/dh2StyleAndLifecycle.routes.js';
import { partitionTransientFailures } from '../services/campaigns/campaignSimGuard.fp.js';
import { ERROR_CODES } from '../constants/errorCodes.js';
const router = Router();
router.use(dh2PartControlRouter);
router.use(dh2PartStartRouter);
router.use(dh2Part7Router);
router.use(dh2StyleAndLifecycleRouter);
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

// ─── POST /api/campaigns/dry-run — Curfew, Probation & AEG-043-P Dry-Run ──
router.post(
  '/dry-run',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      phoneDigits?: string;
      messagePayload?: string;
      nowMs?: number;
    };
    const phoneDigits = String(body.phoneDigits || '').trim();
    const simState = fleetProbationService.getSimState(phoneDigits);
    const result = evaluateCampaignDryRun({
      simState,
      messagePayload: String(body.messagePayload || ''),
      nowMs: typeof body.nowMs === 'number' ? body.nowMs : undefined,
    });
    res.status(result.ok ? 200 : 422).json({
      success: result.ok,
      data: result,
    });
  })
);

// ─── GET /api/campaigns/dh2/diagnose?parts=1,6 — Unified DH2 Diagnose ───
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


// ─── POST /api/campaigns/:id/requeue-transient — Requeue transient failures ─
router.post(
  '/:id/requeue-transient',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params as Record<string, string>;
    validateIdParam(id, 'Campaign ID');

    const campaign = await prisma.campaign.findUnique({ where: { id } });
    if (!campaign) {
      throw new AppError(404, ERROR_CODES.RESOURCE_NOT_FOUND, `Campaign ${id} not found`);
    }

    const failedRecipients = await prisma.campaignRecipient.findMany({
      where: { campaignId: id, status: 'FAILED' },
      select: { id: true, status: true, errorMessage: true },
    });

    const { requeueable, permanent } = partitionTransientFailures(failedRecipients.map((r) => ({ id: r.id, status: r.status, error: r.errorMessage })));
    const requeueIds = requeueable.map((r) => r.id);

    if (requeueIds.length > 0) {
      await prisma.campaignRecipient.updateMany({
        where: { id: { in: requeueIds } },
        data: { status: 'PENDING', errorMessage: null },
      });
    }

    res.setHeader('X-Data-Classification', 'INTERNAL');
    res.status(200).json({
      success: true,
      data: {
        campaignId: id,
        requeuedCount: requeueIds.length,
        permanentFailedCount: permanent.length,
      },
    });
  })
);

export default router;
