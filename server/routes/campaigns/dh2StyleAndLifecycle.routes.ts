import { isLindaOutreachPaused } from '../../services/whatsapp/lindaOutreachPauseState.js';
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
import { requeueDh2Part1TransientFailures } from '../../services/whatsapp/dh2TransientRequeue.service.js';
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

const dh2LifecycleStore = new InMemoryLeadLifecycleStore();
export const dh2LeadLifecycleService = new LeadLifecycleService(dh2LifecycleStore, {
  isPart9Running: () => campaignTelemetryCollector.getSnapshot().parts.part9?.status === 'RUNNING',
  isGloballyPaused: () => isLindaOutreachPaused(),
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
      const leads = await prisma.lead.findMany({
        select: { score: true },
        where: {
          OR: [
            { source: { contains: 'part7', mode: 'insensitive' } },
            { source: { contains: 'imran', mode: 'insensitive' } },
            { notes: { contains: DH2_PART7_CAMPAIGN_ID } },
          ],
        },
      });
      for (const row of leads) {
        const s = row.score ?? 0;
        if (s >= 80) hotCount += 1;
        else if (s >= 50) warmCount += 1;
        else coldCount += 1;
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
        globalOutreachPaused: isLindaOutreachPaused(),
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

// ─── POST /api/campaigns/dh2/part1/requeue-transient — Controlled transient re-queue ─
router.post(
  '/dh2/part1/requeue-transient',
  requirePermission('manage_marketing'),
  asyncHandler(async (req: Request, res: Response) => {
    const {
      dryRun = false,
      batchSize = 20,
      attempt = 0,
      overrideQuietHours = true,
      minConnectedSims = 2,
    } = (req.body || {}) as {
      dryRun?: boolean;
      batchSize?: number;
      attempt?: number;
      overrideQuietHours?: boolean;
      minConnectedSims?: number;
    };

    const result = await requeueDh2Part1TransientFailures({
      dryRun: Boolean(dryRun),
      batchSize: Number(batchSize),
      attempt: Number(attempt),
      overrideQuietHours: Boolean(overrideQuietHours),
      minConnectedSims: Number(minConnectedSims),
    });

    const httpStatus = result.status === 'BLOCKED_INSUFFICIENT_SIMS' ? 409 : 200;
    res.status(httpStatus).json({
      success: result.status !== 'BLOCKED_INSUFFICIENT_SIMS',
      data: result,
    });
  })
);

// ─── GET /api/campaigns/:id — Get campaign detail ────────────────────────
export default router;
