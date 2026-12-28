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
import { evaluateNinaConversationRules } from '../../services/nina/ninaConversationRules.fp.js';
import { setLindaOutreachPaused } from '../../services/whatsapp/lindaOutreachPauseState.js';
import { OutboundIdempotencyGuard } from '../../services/nina/leadToDealPipeline.js';

const dh2OutboundIdempotencyGuard = new OutboundIdempotencyGuard();


const router = Router();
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
      await setLindaOutreachPaused(false);
    }
    campaignTelemetryCollector.updatePart(telemetryKey, { status: 'RUNNING' });

    let recipients = getDh2PartRecipients(part, 'resume', limit);
    if (part === '1') {
      const { syncDh2PmsAndTenancyContacts } = await import(
        '../../services/whatsapp/dh2PmsCampaignSync.js'
      );
      const sync = await syncDh2PmsAndTenancyContacts();
      let upsertedCount = 0;
      let matchedCount = 0;

      const mongooseMod = await import('mongoose');
      if (mongooseMod.default.connection.readyState === 1 && sync.landlords.length > 0) {
        const LeadModel = (await import('../../models/Lead.js')).default;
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

    if (part === '2' && recipients.length === 0) {
      const mongooseMod = await import('mongoose');
      if (mongooseMod.default.connection.readyState === 1) {
        const LeadModel = (await import('../../models/Lead.js')).default;
        const maxSend = Math.max(1, Math.min(500, Number(limit) || 50));
        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const leads = await LeadModel.find({
          tags: { $all: ['dh2-part1', 'ice-cold'] },
          isActive: true,
          $or: [
            { lastContactedAt: { $exists: false } },
            { lastContactedAt: null },
            { lastContactedAt: { $lt: oneDayAgo } },
          ],
        })
          .select('name phone preferredLocations')
          .limit(maxSend)
          .lean();

        recipients = leads
          .filter((l: any) => Boolean(l.phone))
          .map((l: any) => ({
            phone: String(l.phone),
            ownerName: l.name || 'Property Owner',
            cluster: Array.isArray(l.preferredLocations) && l.preferredLocations[0]
              ? String(l.preferredLocations[0])
              : 'DAMAC Hills 2',
          }));

        campaignTelemetryCollector.updatePart('part2', {
          status: 'RUNNING',
          queued: recipients.length,
        });
      }
    }

    if (part === '7' && recipients.length === 0) {
      const part7Result = await runDh2Part7ImranSync({
        dryRun: Boolean(dryRun),
        overrideQuietHours: Boolean(overrideQuietHours),
        limit: Math.max(Number(limit) || 500, 500),
      });
      res.status(200).json({ success: true, data: { ...part7Result, part, dryRun: Boolean(dryRun) } });
      return;
    }

    if (part === '8' && recipients.length === 0) {
      const { DH2_PART7_IMRAN_PHONE, DH2_PART7_MASTER_PHONE } = await import(
        '../../services/whatsapp/dh2Part7ImranSync.service.js'
      );
      const masterSim = lindaMultiSimPool
        .listPoolAccounts()
        .find((a) => a.phoneNumber === DH2_PART7_MASTER_PHONE || a.phoneNumber?.includes('589969886'));
      if (masterSim && masterSim.isConnected) {
        const masterEngine = lindaMultiSimPool.getEngineForAccount(masterSim);
        const allMsgs = await masterEngine.getConversationHistory(DH2_PART7_IMRAN_PHONE, 5000);
        const { NinaPartnerIntelService } = await import('../../services/cobroke/NinaPartnerIntelService.js');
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

    const campaignId = getCampaignIdForPart(part);
    const messageKey = `${campaignId}:part_a_greeting`;
    const quietHoursActive = !overrideQuietHours && isWithinDubaiQuietHours();
    recipients = recipients.filter((r) => {
      const phoneDigits = String(r.phone || '').replace(/\D/g, '');
      const decision = evaluateNinaConversationRules({
        phoneDigits,
        step: 'CONVERSATION_PART_A_GREETING',
        alreadySentThisMessage: dh2OutboundIdempotencyGuard.hasSent(phoneDigits, messageKey),
        isDncSuppressed: false,
        withinQuietHours: quietHoursActive,
        isAuthorizedSender: true,
      });
      if (!decision.allowOutbound) {
        return false;
      }
      if (!dryRun) {
        return dh2OutboundIdempotencyGuard.markSent(phoneDigits, messageKey);
      }
      return true;
    });

    if (!dryRun && recipients.length > 0) {
      if (part === '2') {
        const mongooseMod = await import('mongoose');
        if (mongooseMod.default.connection.readyState === 1) {
          const LeadModel = (await import('../../models/Lead.js')).default;
          const sentPhones = recipients.map((r) => r.phone);
          await LeadModel.updateMany(
            { phone: { $in: sentPhones } },
            { $set: { lastContactedAt: new Date() } }
          ).catch(() => {});
        }
      }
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

export default router;
