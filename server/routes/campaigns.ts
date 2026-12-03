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
    const rawParts = String(req.query.parts || '1,6')
      .split(',')
      .map((p: any) => resolveDh2Part(p))
      .filter((v: any, i: any, a: any) => a.indexOf(v) === i) as Dh2PartNumber[];

    const data = await diagnoseDh2Parts(rawParts.length ? rawParts : ['1', '6']);
    res.status(200).json({ success: true, data });
  })
);

// ─── POST /api/campaigns/dh2/:part/retry-failed — Retry failed DH2 Part ──
router.post(
  '/dh2/:part/retry-failed',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const part = resolveDh2Part(String(req.params.part || '1'));
    const { dryRun = false, overrideQuietHours = false, limit = 20 } = (req.body || {}) as {
      dryRun?: boolean;
      overrideQuietHours?: boolean;
      limit?: number;
    };

    const recipients = getDh2PartRecipients(part, 'retry-failed', limit);
    const result = await executeLindaOutreachHelper(lindaMultiSimPool, {
      recipients,
      dryRun: Boolean(dryRun),
      overrideQuietHours: Boolean(overrideQuietHours),
      campaignId: getCampaignIdForPart(part),
    });

    res.status(200).json({ success: true, data: { part, dryRun: Boolean(dryRun), ...result } });
  })
);

// ─── POST /api/campaigns/dh2/:part/resume — Resume DH2 Part ──────────────
router.post(
  '/dh2/:part/resume',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const part = resolveDh2Part(String(req.params.part || '1'));
    const { dryRun = false, overrideQuietHours = false, limit = 50 } = (req.body || {}) as {
      dryRun?: boolean;
      overrideQuietHours?: boolean;
      limit?: number;
    };

    const recipients = getDh2PartRecipients(part, 'resume', limit);
    const result = await executeLindaOutreachHelper(lindaMultiSimPool, {
      recipients,
      dryRun: Boolean(dryRun),
      overrideQuietHours: Boolean(overrideQuietHours),
      campaignId: getCampaignIdForPart(part),
    });

    res.status(200).json({ success: true, data: { part, dryRun: Boolean(dryRun), ...result } });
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
    const { dryRun = false, overrideQuietHours = false, limit = 20 } = (req.body || {}) as {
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
