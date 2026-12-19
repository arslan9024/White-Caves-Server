import { prisma } from '../../database.js';
import {
  getLindaClientForMode,
  getLindaCoreMode,
  LindaStatus,
} from './linda-core/adapters/LindaCoreAdapter.js';
import {
  buildLindaParitySnapshot,
  emitLindaParitySnapshot,
} from './linda-core/bridge/shadowParityReporter.js';
import { rateLimiter } from './whatsappUtils.js';
import { LINDA_ENABLED } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { normalizeOwnerPhone } from './outreach/OwnerPhoneNormalizer.js';
import {
  buildCompliantDh2BroadcastMessage,
  sanitizePublicListingMessage,
  syncDh2PmsAndTenancyContacts,
} from './dh2PmsCampaignSync.js';
import { triageIncomingDh2Reply } from './dh2ReplyTriage.js';
import { fleetRolePolicyService } from './fleet/fleetRolePolicy.service.js';
import { canSimExecuteFeature } from './fleet/fleetRolePermissions.fp.js';
import type { NinaCampaignFeature } from './fleet/fleetRoles.types.js';

export {
  buildCompliantDh2BroadcastMessage,
  sanitizePublicListingMessage,
  syncDh2PmsAndTenancyContacts,
  triageIncomingDh2Reply,
};

const db = prisma as any;
const DISPATCHABLE_STATUSES = new Set(['draft', 'scheduled']);

function applyTemplate(
  messageTemplate: string,
  templateVars?: Record<string, unknown> | null
): string {
  if (!templateVars || typeof templateVars !== 'object') return messageTemplate;
  let rendered = messageTemplate;
  for (const [key, value] of Object.entries(templateVars)) {
    rendered = rendered.split(`{{${key}}}`).join(String(value));
  }
  return rendered;
}

async function getOrInitLindaForCampaigns() {
  const mode = getLindaCoreMode();
  const linda = getLindaClientForMode({
    sessionPath: process.env.LINDA_SESSIONS_PATH || './.linda-sessions',
    headless: process.env.LINDA_HEADLESS !== 'false',
    autoRestart: true,
  });

  if (LINDA_ENABLED && linda.getStatus() === LindaStatus.DISCONNECTED) {
    try {
      await linda.initialize();
    } catch (err: any) {
      logger.warn(
        `[LindaCampaignService] Auto-init failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  if (mode === 'shadow') {
    emitLindaParitySnapshot(buildLindaParitySnapshot('campaign_get_or_init', linda, mode));
  }

  return linda;
}

export async function dispatchLindaCampaign(
  campaignId: string,
  options?: { simId?: string; ninaFeature?: NinaCampaignFeature }
) {
  const simId = options?.simId ?? 'sim-0';
  const feature: NinaCampaignFeature = options?.ninaFeature ?? 'COLD_LEAD_OUTREACH';
  await fleetRolePolicyService.assertCanDispatch(simId, feature);

  const campaign = await db.lindaBroadcastCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) throw new Error('Campaign not found');

  if (!DISPATCHABLE_STATUSES.has(campaign.status)) {
    throw new Error(`Campaign cannot be dispatched from status: ${campaign.status}`);
  }

  logger.info(
    `[LindaCampaignService] Dispatch start campaign=${campaign.id} status=${campaign.status} targets=${campaign.targetList?.length || 0}`
  );

  const linda = await getOrInitLindaForCampaigns();
  const finalMessage = sanitizePublicListingMessage(
    applyTemplate(
      campaign.messageTemplate,
      campaign.templateVars as Record<string, unknown> | null
    )
  );

  await db.lindaBroadcastCampaign.update({
    where: { id: campaign.id },
    data: {
      status: 'running',
      startedAt: new Date(),
    },
  });

  const recipients = (campaign.targetList || [])
    .map((p: unknown) => {
      const norm = normalizeOwnerPhone(String(p));
      return norm.ok && norm.digits ? norm.digits : '';
    })
    .filter(Boolean);

  if (recipients.length === 0) {
    await db.lindaBroadcastCampaign.update({
      where: { id: campaign.id },
      data: {
        status: 'failed',
        completedAt: new Date(),
        failedCount: 0,
        sentCount: 0,
        results: [{ error: 'no_valid_recipients' }],
      },
    });
    throw new Error('Campaign has no valid recipients after normalization');
  }

  const blockedResults: Array<{ phone: string; error?: string }> = [];
  const allowedRecipients: string[] = [];

  for (const phone of recipients) {
    const allowance = rateLimiter.canSend(phone);
    if (allowance.allowed) {
      allowedRecipients.push(phone);
    } else {
      blockedResults.push({
        phone,
        error: `rate_limited_retry_after_${allowance.retryAfterMs}ms`,
      });
    }
  }

  const sendResults = await linda.broadcastMessage(allowedRecipients, finalMessage);
  const combinedResults = [...sendResults, ...blockedResults];
  const sentCount = combinedResults.filter((r: any) => !r.error).length;
  const failedCount = combinedResults.filter((r: any) => !!r.error).length;

  const status = failedCount === 0 ? 'completed' : sentCount > 0 ? 'completed' : 'failed';

  logger.info(
    `[LindaCampaignService] Dispatch complete campaign=${campaign.id} status=${status} sent=${sentCount} failed=${failedCount}`
  );

  return db.lindaBroadcastCampaign.update({
    where: { id: campaign.id },
    data: {
      status,
      sentCount,
      failedCount,
      completedAt: new Date(),
      results: combinedResults,
    },
  });
}

export async function dispatchDueLindaCampaigns(limit = 20) {
  const now = new Date();
  const dueCampaigns = await db.lindaBroadcastCampaign.findMany({
    where: {
      status: 'scheduled',
      scheduledAt: { lte: now },
    },
    orderBy: { scheduledAt: 'asc' },
    take: limit,
    select: { id: true },
  });

  const results: Array<{ id: string; success: boolean; error?: string }> = [];
  for (const c of dueCampaigns) {
    try {
      await dispatchLindaCampaign(c.id);
      results.push({ id: c.id, success: true });
    } catch (err: any) {
      results.push({
        id: c.id,
        success: false,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  logger.info(
    `[LindaCampaignService] Due dispatch summary due=${dueCampaigns.length} dispatched=${results.filter((r: any) => r.success).length} failed=${results.filter((r: any) => !r.success).length}`
  );

  return {
    due: dueCampaigns.length,
    dispatched: results.filter((r: any) => r.success).length,
    failed: results.filter((r: any) => !r.success).length,
    results,
  };
}

let campaignSchedulerInterval: ReturnType<typeof setInterval> | null = null;
let schedulerRunning = false;
const lindaSimReservations = new Map<string, number>();

export async function runLindaCampaignSchedulerTick(
  candidates?: readonly import('./fleet/fleetDispatchSelector.fp.js').DispatchSimCandidate[],
): Promise<'ran' | 'skipped'> {
  if (schedulerRunning) return 'skipped';
  const { lindaCampaignGuard } = await import('./lindaCampaignGuard.service.js');
  if (!lindaCampaignGuard.isLaneEligible('linda-campaign-scheduler')) return 'skipped';

  if (candidates && candidates.length > 0) {
    await fleetRolePolicyService.ensureBootstrapped();
    const eligibleCandidates = candidates.filter((c) => {
      if (fleetRolePolicyService.isSimUnderReviewSync(c.simId)) return false;
      const p = fleetRolePolicyService.getPolicyBySimSync(c.simId);
      return !p || canSimExecuteFeature(p, 'COLD_LEAD_OUTREACH').allowed;
    });
    const { reserveHealthyDispatchSim } = await import('./fleet/fleetDispatchSelector.fp.js');
    const reservation = reserveHealthyDispatchSim(eligibleCandidates, lindaSimReservations);
    if (!reservation.ok) {
      if (reservation.earliestNextEligibleAtMs !== null) {
        lindaCampaignGuard.setLaneSleepUntil('linda-campaign-scheduler', reservation.earliestNextEligibleAtMs);
      }
      return 'skipped';
    }
  }

  schedulerRunning = true;
  try {
    const result = await dispatchDueLindaCampaigns();
    if (result.due > 0) {
      logger.info(
        `[LindaCampaignScheduler] Processed due campaigns: due=${result.due}, dispatched=${result.dispatched}, failed=${result.failed}`
      );
    }
    if (result.dispatched > 0) {
      const pacing = lindaCampaignGuard.recordLaneDispatch({
        laneKey: 'linda-campaign-scheduler',
        dailyQuota: 20,
        sentToday: result.dispatched,
      });
      logger.info(
        `[LindaCampaignScheduler] Next eligible window in ${Math.round(pacing.jitteredDelayMs / 60_000)}m (dispatched=${result.dispatched})`
      );
    }
    return 'ran';
  } catch (err: any) {
    logger.error('[LindaCampaignScheduler] Batch error:', err);
    return 'ran';
  } finally {
    schedulerRunning = false;
  }
}

export function startLindaCampaignScheduler(): void {
  if (campaignSchedulerInterval) {
    logger.info('[LindaCampaignScheduler] Already running');
    return;
  }

  const isDev = process.env.NODE_ENV !== 'production';
  const enabled = isDev
    ? process.env.ENABLE_DEV_LINDA_CAMPAIGN_SCHEDULER === 'true'
    : LINDA_ENABLED;

  if (!enabled) {
    logger.info('[LindaCampaignScheduler] Disabled in current environment');
    return;
  }

  const intervalMs = isDev ? 60_000 : 5 * 60 * 1000;

  campaignSchedulerInterval = setInterval(() => {
    void runLindaCampaignSchedulerTick();
  }, intervalMs);

  logger.info(
    `[LindaCampaignScheduler] Started (${isDev ? 'development' : 'production'}) every ${intervalMs / 1000}s`
  );
}

export function stopLindaCampaignScheduler(): void {
  if (!campaignSchedulerInterval) return;
  clearInterval(campaignSchedulerInterval);
  campaignSchedulerInterval = null;
  logger.info('[LindaCampaignScheduler] Stopped');
}
