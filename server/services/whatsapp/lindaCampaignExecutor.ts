import logger from '../../utils/logger.js';
import { PRIMARY_MASTER_PHONE } from './leasingSimOutreachFormula.js';
import { isPrimaryMasterAccount, normalizePhoneDigits } from './lindaPoolAccountsConfig.js';
import { DH2_LANDLORD_TEMPLATES } from './dh2LandlordReplyVaultSync.js';
import {
  computeCadenceGapMs,
  computeSimRemainingCooldownMs,
  isDubaiBusinessHours,
  isFridayPrayerPause,
  rotateTemplate,
  simulateTyping,
} from './anti-ban/index.js';
import { NinaLandlordCampaignService } from '../nina/ninaLandlordCampaignService.js';
import { isLindaOutreachPaused } from './lindaOutreachPauseState.js';
import { computeSimWarmupPolicy, isPhoneSuppressed, scheduleHunter3TouchCadence } from './dh2OutreachGovernanceService.js';
import {
  computeAdaptiveJitterDelayMs,
  isDncOptOutKeyword,
  isWithinDubaiQuietHours,
  resolveCampaignIdMetadata,
} from './campaignGuardrails.fp.js';
import {
  formatPhoneToJid,
  isValidWhatsAppDigits,
  normalizePhoneToE164Digits,
} from './phoneCodec.fp.js';
import { waitUntilConnectedHelper } from './engine/whatsAppEngineLifecycle.js';
import { emitLogOutput, emitStatsCampaign } from '../../websocket/telemetry/telemetryNamespace.js';
import { campaignTelemetryCollector } from './campaignTelemetryCollector.service.js';
import { classifyPhoneTarget } from '../../../shared/phone/index.js';
import {
  computeHumanSendIntervalMs,
  computeRateLimitBackoffMs,
  isWithinDubaiCampaignHours,
} from './campaignPacing.fp.js';
import { lindaCampaignGuard } from './lindaCampaignGuard.service.js';
import { lindaCampaignOutbox, type LindaCampaignOutboxService } from './lindaCampaignOutbox.service.js';
import { jidValidationCache } from './jidValidationCache.js';
import { fleetRolePolicyService } from './fleet/fleetRolePolicy.service.js';
import type { NinaCampaignFeature } from './fleet/fleetRoles.types.js';
import {
  CampaignFleetDispatcherService,
  type CampaignDispatchOutcome,
  type CampaignManagerId,
  type OutboundCampaignJob,
} from './campaignFleetDispatcher.service.js';

const log = logger;
const campaignCheckpoints = new Map<string, Set<string>>();
let shutdownPaused = false;

export function pauseCampaignsOnShutdown(): void {
  shutdownPaused = true;
  log.warn('[LindaCampaignExecutor] SIGTERM received — pausing active outreach campaigns.');
}

export function isCampaignShutdownPaused(): boolean {
  return shutdownPaused;
}

export function getCampaignCheckpoint(checkpointId: string): string[] {
  return Array.from(campaignCheckpoints.get(checkpointId) ?? []);
}

export function resolveCampaignManagerForCommunity(community?: string): CampaignManagerId {
  return community === 'The Valley' ? 'DINA_COLSON_THE_VALLEY' : 'YAMINA_BELKASEM_DH2';
}

export async function dispatchCampaignJobViaFleet(
  dispatcher: CampaignFleetDispatcherService,
  job: Omit<OutboundCampaignJob, 'managerId'> & { managerId?: CampaignManagerId }
): Promise<CampaignDispatchOutcome> {
  const managerId = job.managerId ?? resolveCampaignManagerForCommunity(job.community);
  return dispatcher.dispatchCampaignMessage({
    ...job,
    managerId,
  });
}

export async function executeLindaOutreachHelper(pool: any, input: {
    recipients: Array<{ phone: string; ownerName?: string; cluster?: string; unitRef?: string; bedrooms?: string; lastInboundText?: string }>;
    templates?: string[];
    dryRun?: boolean;
    respectBusinessHours?: boolean;
    scheduleCadence?: boolean;
    campaignId?: string;
    checkpointId?: string;
    overrideQuietHours?: boolean;
    simActivatedAtMap?: Record<string, Date | string>;
    dbOverride?: any;
    outboxOverride?: LindaCampaignOutboxService;
    skipSendDelay?: boolean;
    ninaFeature?: NinaCampaignFeature;
    enforceFleetPolicy?: boolean;
  }) {
    if (shutdownPaused) {
      return { total: 0, sent: 0, dryRunCount: 0, dncSuppressedCount: 0, dispatched: 0, scheduled: 0, suppressed: input.recipients.length, failed: 0, activeSimCount: 0, policyViolations: ['SIGTERM_CAMPAIGN_PAUSED'], primaryMasterProtected: PRIMARY_MASTER_PHONE, plan: [] };
    }
    if (!input.dryRun && isLindaOutreachPaused()) {
      log.warn('[CIRCUIT BREAKER] All outreach campaigns are currently paused by MD.');
      return { total: 0, sent: 0, dryRunCount: 0, dncSuppressedCount: 0, dispatched: 0, scheduled: 0, suppressed: input.recipients.length, failed: 0, activeSimCount: 0, policyViolations: ['GLOBAL_OUTREACH_PAUSED'], primaryMasterProtected: PRIMARY_MASTER_PHONE, plan: [] };
    }
    await fleetRolePolicyService.ensureBootstrapped();
    const ninaFeature: NinaCampaignFeature = input.ninaFeature ?? 'COLD_LEAD_OUTREACH';
    const isSimPolicyAllowed = (phoneDigitsOrPhone: string): boolean =>
      fleetRolePolicyService.evaluateCampaignDispatchGateSync(phoneDigitsOrPhone, ninaFeature, {
        enforceFleetPolicy: input.enforceFleetPolicy,
        explicitFeature: Boolean(input.ninaFeature),
      }).allowed;
    const { campaignId, isImranIsolated } = resolveCampaignIdMetadata(input.campaignId);
    const checkpointKey = input.checkpointId || campaignId;
    const completedPhones = campaignCheckpoints.get(checkpointKey) ?? new Set<string>();
    campaignCheckpoints.set(checkpointKey, completedPhones);
    const templates = input.templates?.length ? input.templates : DH2_LANDLORD_TEMPLATES;
    const hunterAccounts = pool.listPoolAccounts().filter((a: any) => !isPrimaryMasterAccount(a) && isSimPolicyAllowed(a.phoneNumber || a.id));
    const connectedHunters = hunterAccounts.filter((a: any) => a.isConnected);
    campaignTelemetryCollector.setWhatsappConnected(connectedHunters.length > 0);
    campaignTelemetryCollector.updatePart(campaignId, {
      status: input.dryRun ? 'PAUSED' : 'RUNNING',
      total: input.recipients.length,
      queued: input.recipients.length,
    });
    const activeHunters = connectedHunters.length ? connectedHunters : hunterAccounts;
    const availableHunterPhones = activeHunters.filter((a: any) => {
      const warmup = computeSimWarmupPolicy(input.simActivatedAtMap?.[a.phoneNumber]);
      return a.hourlySent < Math.min(a.hourlyLimit, warmup.hourlyCap);
    }).map((a: any) => a.phoneNumber);
    const fridayPause = isFridayPrayerPause();
    const respectHours = input.overrideQuietHours ? false : input.respectBusinessHours !== false;
    const outsideHours =
      respectHours &&
      (!isDubaiBusinessHours() || isWithinDubaiQuietHours() || !isWithinDubaiCampaignHours(new Date()) || fridayPause);
    const outbox = input.outboxOverride ?? lindaCampaignOutbox;

    const plan: Array<{
      to: string; assignedSim: string; delayMs: number; message: string; campaignId: string; isImranIsolated: boolean;
      status: 'sent' | 'dry_run' | 'queued_outside_hours' | 'no_connected_sim' | 'rate_capped' | 'dnc_suppressed' | 'skipped_invalid_jid' | 'circuit_breaker' | 'error';
      error?: string;
    }> = [];
    let consecutiveRateLimitErrors = 0;
    let consecutiveSentCount = 0;
    const lastSimSentAt = new Map<string, number>();

    for (let i = 0; i < input.recipients.length; i++) {
      if (shutdownPaused) break;
      const target = input.recipients[i];
      const classified = classifyPhoneTarget(target.phone);
      const cleanTo = classified.digits || normalizePhoneToE164Digits(target.phone) || normalizePhoneDigits(target.phone);
      const jid = classified.whatsappNetJid || formatPhoneToJid(cleanTo);
      if (completedPhones.has(cleanTo) || !outbox.canDispatch(campaignId, cleanTo)) continue;
      outbox.enqueue(campaignId, cleanTo);
      const delayMs = input.skipSendDelay || i === 0 ? 0 : Math.max(computeAdaptiveJitterDelayMs(), computeHumanSendIntervalMs());
      const rawMessage = rotateTemplate('dh2-landlord-outreach', templates)
        .replace(/\{\{ownerName\}\}/g, target.ownerName || 'Valued Owner')
        .replace(/\{\{cluster\}\}/g, target.cluster || 'DAMAC Hills 2')
        .replace(/\{\{unitRef\}\}/g, target.unitRef || 'your villa/townhouse')
        .replace(/\{\{bedrooms\}\}/g, target.bedrooms || '3')
        .replace(/\{\{[^}]+\}\}/g, '');

      const guardCheck = lindaCampaignGuard.validateOutboundMessage(campaignId, cleanTo, rawMessage);
      if (!guardCheck.allowed) {
        plan.push({ to: cleanTo, assignedSim: 'none', delayMs: 0, message: rawMessage, campaignId, isImranIsolated, status: 'dnc_suppressed', error: guardCheck.reason });
        continue;
      }
      const message = guardCheck.sanitizedMessage;

      if (isDncOptOutKeyword(target.lastInboundText || '') || (await isPhoneSuppressed(cleanTo, input.dbOverride))) {
        outbox.transition(campaignId, cleanTo, 'OPTED_OUT', 'Global DNC opt-out active');
        plan.push({ to: cleanTo, assignedSim: 'none', delayMs: 0, message, campaignId, isImranIsolated, status: 'dnc_suppressed', error: 'Global DNC opt-out active' });
        continue;
      }
      const now = Date.now();
      const nonMasterHunters = pool.listPoolAccounts()
        .filter((a: any) => !isPrimaryMasterAccount(a) && isSimPolicyAllowed(a.phoneNumber || a.id))
        .filter((a: any) => !connectedHunters.length || a.isConnected)
        .filter((a: any) => (pool.simErrorCooldownUntil.get(a.phoneNumber) ?? 0) <= now)
        .filter((a: any) => {
          const warmup = computeSimWarmupPolicy(input.simActivatedAtMap?.[a.phoneNumber]);
          return a.hourlySent < Math.min(a.hourlyLimit, warmup.hourlyCap);
        });
      const eligibleHunters = nonMasterHunters.length > 0
        ? nonMasterHunters
        : pool.listPoolAccounts().filter((a: any) => isSimPolicyAllowed(a.phoneNumber || a.id) && (!connectedHunters.length || a.isConnected));
      const selectedSimAccount =
        eligibleHunters.length > 0 ? eligibleHunters[i % eligibleHunters.length] : null;
      const selectedSim = selectedSimAccount ? selectedSimAccount.phoneNumber : null;
      if (!selectedSim || !selectedSimAccount) {
        plan.push({ to: cleanTo, assignedSim: 'none', delayMs, message, campaignId, isImranIsolated, status: 'rate_capped', error: 'All eligible Hunter SIMs blocked by policy or at warmup/hourly cap' });
        continue;
      }
      if (!isSimPolicyAllowed(selectedSimAccount.phoneNumber || selectedSimAccount.id)) {
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs: 0, message, campaignId, isImranIsolated, status: 'dnc_suppressed', error: 'POLICY_BLOCKED' });
        continue;
      }
      if (isPrimaryMasterAccount(selectedSimAccount)) {
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs: 0, message, campaignId, isImranIsolated, status: 'dnc_suppressed', error: 'PRIMARY_MASTER_COLD_OUTREACH_BLOCKED' });
        continue;
      }
      if (input.dryRun) {
        pool.rotator.recordSend(selectedSim);
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, campaignId, isImranIsolated, status: 'dry_run' });
        continue;
      }
      if (outsideHours) {
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, campaignId, isImranIsolated, status: 'queued_outside_hours', error: fridayPause ? 'Friday prayer pause (12:00–14:30 GST)' : 'Dubai quiet hours (20:30–09:00 Asia/Dubai)' });
        continue;
      }
      const ninaAuth = NinaLandlordCampaignService.validateOutreachAuthorization({
        campaignId,
        partId: 'part-1-discovery-greeting',
        recipientPhone: cleanTo,
        messageText: message,
        senderPhone: selectedSim,
        overrideQuietHours: Boolean(input.overrideQuietHours),
      });
      if (!ninaAuth.authorized) {
        plan.push({ to: cleanTo, assignedSim: 'none', delayMs: 0, message, campaignId, isImranIsolated, status: 'dnc_suppressed', error: ninaAuth.reason });
        continue;
      }
      const account = pool.findAccount(selectedSim)!;
      const engine = pool.getEngineForAccount(account);
      const isReady = await waitUntilConnectedHelper(engine, 15_000);
      if (!isReady) {
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, campaignId, isImranIsolated, status: 'no_connected_sim', error: `Hunter SIM ${selectedSim} not paired yet` });
        emitLogOutput('WARN', 'DH2 Campaign Queue', `Hunter SIM ${selectedSim} not ready for ${cleanTo}`, { campaignId, selectedSim });
        continue;
      }
      if (!classified.isWhatsappCallable || !isValidWhatsAppDigits(cleanTo)) {
        outbox.transition(campaignId, cleanTo, 'PERMANENT_FAIL', classified.rejectionReason || `Invalid phone digits: ${target.phone}`);
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, campaignId, isImranIsolated, status: 'skipped_invalid_jid', error: classified.rejectionReason || `Invalid phone digits: ${target.phone}` });
        campaignTelemetryCollector.recordFailure(campaignId, classified.rejectionReason || `Invalid phone digits`, true);
        continue;
      }
      const cadence = input.skipSendDelay || i === 0 ? { delayMs: 0, isMicroBreak: false } : computeCadenceGapMs({ consecutiveSent: consecutiveSentCount });
      const simCooldownMs = input.skipSendDelay || !selectedSim ? 0 : computeSimRemainingCooldownMs(lastSimSentAt.get(selectedSim), undefined, Date.now());
      const effectiveDelayMs = input.skipSendDelay || i === 0 ? 0 : Math.max(delayMs, cadence.delayMs, simCooldownMs);
      if (effectiveDelayMs > 0) await new Promise((resolve: any) => setTimeout(resolve, effectiveDelayMs));
      try {
        outbox.transition(campaignId, cleanTo, 'SENDING');
        if (typeof engine.onWhatsApp === 'function') {
          const jidCheck = await jidValidationCache.checkJid(jid || cleanTo, (targetJid: any) => engine.onWhatsApp(targetJid));
          if (!jidCheck.exists) {
            const reason = jidCheck.quarantined
              ? `Number ${cleanTo} quarantined after 2x failed onWhatsApp checks`
              : `Number ${cleanTo} is not registered on WhatsApp`;
            outbox.transition(campaignId, cleanTo, 'PERMANENT_FAIL', reason);
            plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, campaignId, isImranIsolated, status: 'skipped_invalid_jid', error: reason });
            emitLogOutput('WARN', 'DH2 Campaign Queue', `Skipped invalid JID ${cleanTo} (${jidCheck.quarantined ? 'quarantined' : 'not on WhatsApp'})`, { campaignId, selectedSim });
            continue;
          }
        }
        await simulateTyping(engine, jid || cleanTo, message.length);
        await engine.sendMessage(cleanTo, message);
        outbox.transition(campaignId, cleanTo, 'SENT');
        pool.clearSimErrorCooldown?.(selectedSim);
        consecutiveRateLimitErrors = 0;
        consecutiveSentCount++;
        lastSimSentAt.set(selectedSim, Date.now());
        completedPhones.add(cleanTo);
        pool.rotator.recordSend(selectedSim);
        if (input.scheduleCadence !== false) {
          await scheduleHunter3TouchCadence({
            landlordPhone: cleanTo, ownerName: target.ownerName, cluster: target.cluster || 'DAMAC Hills 2',
            unitRef: target.unitRef || 'TBD', bedrooms: target.bedrooms, hunterSimPhone: selectedSim, dbOverride: input.dbOverride,
          });
        }
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, campaignId, isImranIsolated, status: 'sent' });
        campaignTelemetryCollector.recordSend(campaignId, Math.round(delayMs / 1000));
        emitLogOutput('INFO', 'DH2 Campaign Queue', `Sent DH2 outreach to ${cleanTo} via ${selectedSim}`, { campaignId, delayMs });
        emitStatsCampaign({
          campaignId,
          sent: plan.filter((p: any) => p.status === 'sent').length,
          delivered: plan.filter((p: any) => p.status === 'sent').length,
          replied: 0,
          failed: plan.filter((p: any) => p.status === 'error').length,
          nextSendEtaSeconds: Math.round(effectiveDelayMs / 1000),
          timestamp: new Date().toISOString(),
        });
      } catch (err: any) {
        const errMsg = err instanceof Error ? err.message : 'Send failed';
        const isRateOrForbidden = /\b(429|403|rate.?limit|forbidden)\b/i.test(errMsg);
        consecutiveRateLimitErrors = isRateOrForbidden ? consecutiveRateLimitErrors + 1 : 0;
        const cooldownMs = isRateOrForbidden ? computeRateLimitBackoffMs(consecutiveRateLimitErrors) : 60_000;
        if (!isRateOrForbidden || consecutiveRateLimitErrors >= 3) {
          if (typeof pool.markSimErrorCooldown === 'function') {
            pool.markSimErrorCooldown(selectedSim, cooldownMs);
          } else {
            pool.simErrorCooldownUntil.set(selectedSim, Date.now() + cooldownMs);
          }
        }
        outbox.transition(campaignId, cleanTo, 'RETRYABLE_FAIL', errMsg);
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, campaignId, isImranIsolated, status: 'error', error: errMsg });
        campaignTelemetryCollector.recordFailure(campaignId, errMsg, false);
        emitLogOutput('ERROR', 'DH2 Campaign Queue', `Failed DH2 outreach to ${cleanTo}: ${errMsg}`, { campaignId, selectedSim });
        if (consecutiveRateLimitErrors >= 3) {
          campaignTelemetryCollector.updatePart(campaignId, { status: 'STALLED', lastError: 'CIRCUIT_BREAKER_429_403' });
          emitLogOutput('ERROR', 'DH2 Campaign Queue', `Circuit breaker tripped after 3 consecutive 429/403 errors`, { campaignId, selectedSim });
          plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs: 0, message: '', campaignId, isImranIsolated, status: 'circuit_breaker', error: 'CIRCUIT_BREAKER_429_403' });
          break;
        }
      }
    }

    return {
      total: plan.length, sent: plan.filter((p: any) => p.status === 'sent').length,
      dryRunCount: plan.filter((p: any) => p.status === 'dry_run').length,
      dncSuppressedCount: plan.filter((p: any) => p.status === 'dnc_suppressed').length,
      connectedHunterSims: connectedHunters.length, primaryMasterProtected: PRIMARY_MASTER_PHONE,
      outsideDubaiHours: outsideHours, fridayPrayerPauseActive: fridayPause, plan,
    };
  }
