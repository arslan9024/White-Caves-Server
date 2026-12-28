/**
 * dh2Part1LiveRunner.ts
 * White Caves Real Estate LLC — Live DH2 Part 1 Campaign Dispatcher & Real-Time Google Sheets Logger
 *
 * Activates ONLY when MD explicitly sets `camp-damac-hills-2` -> `part-1-discovery-greeting`
 * status === 'running' in `data/campaign-workspace/area-campaign-targets.json`.
 *
 * Enforces:
 * - Dubai daytime curfew (09:30–19:30 GST) & Friday prayer pause (12:00–14:30 GST)
 * - Strict Account Affinity (historic clients stay locked to their original WhatsApp SIM)
 * - Anti-ban pacing (1 send per 55s tick, max 12/day per SIM, max 75/day fleet)
 * - Idempotent sent registry (`data/campaign-workspace/dh2-part1-sent-log.json`)
 * - Real-time Google Sheets sync (`Live_Outbound_Log` + `Daily_Summary`)
 *
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

import { createLogger } from '../../utils/logger.js';
import { NinaLandlordCampaignService } from './ninaLandlordCampaignService.js';
import { NINA_HUNTER_FLEET } from './ninaHunterFleetConfig.js';
import { normalizePhoneDigits } from '../whatsapp/LindaMultiSimPoolService.js';
import { sessionRecoveryService } from '../whatsapp/recovery/sessionRecovery.service.js';
import { isFridayPrayerPause } from '../whatsapp/anti-ban/index.js';
import { masterScheduleGuard } from '../whatsapp/masterScheduleGuard.service.js';
import { isPhoneSuppressed, suppressPhoneOptOut } from '../whatsapp/dh2OutreachGovernanceService.js';
import { recordDeliveryLog } from '../whatsapp/dh2CampaignSequencesService.js';
import { upsertDailyCampaignSummaryRow } from '../campaign/campaignResultsSheetSync.js';
import {
  inspectLiveFleetHistoryBeforeSend,
} from './ninaPreSendConversationAnalyzer.js';
import {
  simulatePreSendReaction,
  runSyntheticStressTest,
} from './ninaIntelligence.js';
import {
  validateAndNormalizeUaeJid,
  checkExistingConversationHistory,
  checkHumanTakeoverAndOptOutGate,
  checkBusinessWindowAndRateLimit,
  markGatePass,
} from './preConversationGates.js';
import { forwardWhatsappRejectionToCallSection } from './occasionCallConsentService.js';
import {
  DEFAULT_SENT_LOG_PATH,
  buildPart1DeliveryEntry,
  getTodayGstDate,
  loadPart1Drafts,
  loadSentLedger,
  saveSentLedger,
  type Dh2SentEntry,
  type Dh2SentLedger,
} from './dh2Part1SentLedger.js';
import {
  defaultGetConnectedEngine,
  defaultIsPart1Running,
  defaultUpdateCompletedCount,
  getDailyCapForSim,
  type Part1RunnerDeps,
  type Part1TickResult,
} from './dh2Part1LiveRunner.types.js';
export { getTodayGstDate, loadSentLedger, saveSentLedger, type Dh2SentEntry, type Dh2SentLedger };
export type { Part1RunnerDeps, Part1TickResult };
import { evaluateGstScheduleGuard } from '../whatsapp/scheduleGuard.fp.js';
import { fleetRolePolicyService } from '../whatsapp/fleet/fleetRolePolicy.service.js';
const log = createLogger('Dh2Part1LiveRunner');
let lastScheduleBlockReason: string | null = null;

const invalidRecipientPhones = new Set<string>();

/**
 * Executes a single paced Part 1 dispatch tick (at most 1 outbound WhatsApp message per tick).
 */
export async function runDh2Part1Tick(deps: Part1RunnerDeps = {}): Promise<Part1TickResult> {
  const now = deps.nowDate ? deps.nowDate() : new Date();
  const todayGst = getTodayGstDate(now);
  const sentLogPath = deps.sentLogPath || DEFAULT_SENT_LOG_PATH();
  const ledger = loadSentLedger(sentLogPath);

  const todayEntries = ledger.entries.filter((e: any) => e.dateGst === todayGst);
  const todaySent = todayEntries.filter((e: any) => e.status === 'sent');
  const todayFailed = todayEntries.filter((e: any) => e.status !== 'sent');

  const isRunning = deps.isPart1Running ? deps.isPart1Running() : defaultIsPart1Running();
  if (!isRunning) {
    return { action: 'skipped_paused', reason: 'Part 1 status is not running', todaySentCount: todaySent.length, todayFailedCount: todayFailed.length };
  }

  const gstGuard = evaluateGstScheduleGuard(now.getTime());
  if (!gstGuard.allowed || !masterScheduleGuard.canSendOutbound()) {
    const reason = !gstGuard.allowed ? gstGuard.reason : 'Master Schedule off-hours or warm-up active';
    if (lastScheduleBlockReason !== reason) {
      lastScheduleBlockReason = reason;
      log.info(`[DH2-Part1] Pausing dispatch outside active GST window: ${reason} (next open: ${gstGuard.nextOpenIso})`);
    }
    return { action: 'skipped_curfew', reason, todaySentCount: todaySent.length, todayFailedCount: todayFailed.length };
  }
  lastScheduleBlockReason = null;

  if (isFridayPrayerPause(now)) {
    return { action: 'skipped_curfew', reason: 'Friday prayer pause (12:00–14:30 GST)', todaySentCount: todaySent.length, todayFailedCount: todayFailed.length };
  }

  const gstHour = (now.getUTCHours() + 4) % 24;
  const gstMin = now.getUTCMinutes();
  const withinCurfew = (gstHour > 9 || (gstHour === 9 && gstMin >= 30)) && (gstHour < 19 || (gstHour === 19 && gstMin <= 30));
  if (!withinCurfew) {
    return { action: 'skipped_curfew', reason: `Outside Dubai daytime window 09:30–19:30 GST (now ${gstHour}:${String(gstMin).padStart(2, '0')})`, todaySentCount: todaySent.length, todayFailedCount: todayFailed.length };
  }

  const fleetDailyCap = 75;
  if (todaySent.length >= fleetDailyCap) {
    return { action: 'skipped_daily_cap', reason: `Fleet daily anti-ban cap (${fleetDailyCap}) reached for ${todayGst}`, todaySentCount: todaySent.length, todayFailedCount: todayFailed.length };
  }

  const alreadyProcessed = new Set(ledger.entries.map((e: any) => e.phoneDigits));
  const simSentToday = new Map<string, number>();
  for (const e of todaySent) {
    const k = normalizePhoneDigits(e.senderSim);
    simSentToday.set(k, (simSentToday.get(k) || 0) + 1);
  }

  const drafts = loadPart1Drafts(deps.draftsPath);
  const getEngine = deps.getConnectedEngine || defaultGetConnectedEngine;
  await fleetRolePolicyService.ensureBootstrapped();
  const canSimRunPart1 = (sim: string): boolean => fleetRolePolicyService.evaluateCampaignDispatchGateSync(sim, 'COLD_LEAD_OUTREACH').allowed;
  const isRecovering =
    deps.isSessionRecovering ||
    ((simPhone: string) => sessionRecoveryService.isSessionRecovering(normalizePhoneDigits(simPhone)));
  const hasConnectedSim = drafts.some(
    (d) => canSimRunPart1(d.senderAccountPhone) && !isRecovering(d.senderAccountPhone) && Boolean(getEngine(d.senderAccountPhone))
  );
  if (!hasConnectedSim) {
    return {
      action: 'skipped_no_sim',
      reason: 'No connected WhatsApp SIM available; skipping pre-conversation gates',
      todaySentCount: todaySent.length,
      todayFailedCount: todayFailed.length,
    };
  }
  const checkSuppressed = deps.checkSuppressed || ((digits: string) => isPhoneSuppressed(digits));
  const suppressOptOut =
    deps.suppressOptOut ||
    ((phone: string, reason: string, meta?: { ownerName?: string; cluster?: string }) =>
      forwardWhatsappRejectionToCallSection({
        phone,
        ownerName: meta?.ownerName,
        cluster: meta?.cluster,
        reason,
      }).catch(() => suppressPhoneOptOut({ phone, reason })));
  const inspectLiveHistory = deps.inspectLiveHistory || inspectLiveFleetHistoryBeforeSend;
  const recordLog = deps.recordDelivery || recordDeliveryLog;
  const syncSummary = deps.syncDailySummary || upsertDailyCampaignSummaryRow;

  for (const draft of drafts) {
    if (isRecovering(draft.senderAccountPhone)) {
      log.info(
        `[DH2 Part 1] ⏸ PAUSED dispatch for SIM ***${normalizePhoneDigits(draft.senderAccountPhone).slice(-4)} (vault recovery) — lead remains PENDING`
      );
      continue;
    }
    if (invalidRecipientPhones.has(draft.recipientPhone)) continue;
    // Gate 1: validateAndNormalizeUaeJid()
    const jidGate = await validateAndNormalizeUaeJid(draft.recipientPhone);
    if (!jidGate.passed || !jidGate.normalizedDigits) {
      invalidRecipientPhones.add(draft.recipientPhone);
      alreadyProcessed.add(draft.recipientPhone);
      const invalidReason = jidGate.reason ?? 'invalid_uae_mobile_format';
      ledger.entries.push({
        phoneDigits: draft.recipientPhone,
        recipientPhone: draft.recipientPhone,
        senderSim: draft.senderAccountPhone,
        ownerName: draft.ownerName,
        cluster: draft.cluster,
        stage: draft.lifecycleStage,
        status: 'failed',
        dateGst: getTodayGstDate(),
        reason: invalidReason,
        error: invalidReason,
        timestampIso: new Date().toISOString(),
      });
      saveSentLedger(ledger, sentLogPath);
      continue;
    }
    const cleanTo = jidGate.normalizedDigits;
    if (alreadyProcessed.has(cleanTo)) continue;

    // Gate 2: checkExistingConversationHistory() across ALL connected WhatsApp lines
    const historyGate = await checkExistingConversationHistory(
      draft.recipientPhone,
      draft.senderAccountPhone,
      inspectLiveHistory
    );
    const historyCheck = historyGate.historyAnalysis!;
    if (!historyGate.passed || !historyCheck.approved) {
      if (historyCheck.shouldSuppressGlobally) {
        await suppressOptOut(cleanTo, historyCheck.reason, {
          ownerName: draft.ownerName,
          cluster: draft.cluster,
        });
      }
      const ledgerStatus = historyCheck.shouldSuppressGlobally ? 'dnc_suppressed' : 'skipped_history';
      ledger.entries.push({
        phoneDigits: cleanTo,
        recipientPhone: draft.recipientPhone,
        senderSim: historyCheck.recommendedSenderSim,
        ownerName: draft.ownerName,
        cluster: draft.cluster,
        stage: draft.lifecycleStage,
        status: ledgerStatus,
        dateGst: todayGst,
        timestampIso: now.toISOString(),
        error: historyCheck.reason,
      });
      saveSentLedger(ledger, sentLogPath);
      await recordLog(buildPart1DeliveryEntry(now, cleanTo, draft, historyCheck.recommendedSenderSim, ledgerStatus, historyCheck.reason));
      log.info(`[DH2 Part 1] ⊘ SKIPPED ${draft.recipientPhone} (${draft.ownerName}) — ${historyCheck.reason}`);
      continue;
    }

    // 2. Respect live-resolved account affinity; for cold leads with no history, round-robin across all healthy connected SIMs
    let targetSenderSim = historyCheck.recommendedSenderSim || draft.senderAccountPhone;
    let engine = canSimRunPart1(targetSenderSim) ? getEngine(targetSenderSim) : null;
    if (!engine && !historyCheck.historicLineFound) {
      const candidates = NINA_HUNTER_FLEET
        .filter((a: any) => canSimRunPart1(a.phoneNumber) && (simSentToday.get(a.digits) || 0) < a.dailyNewConvLimit)
        .sort((a: any, b: any) => (simSentToday.get(a.digits) || 0) - (simSentToday.get(b.digits) || 0));
      for (const cand of candidates) {
        const candEngine = getEngine(cand.phoneNumber);
        if (candEngine) {
          targetSenderSim = cand.phoneNumber;
          engine = candEngine;
          break;
        }
      }
    }
    if (!engine || !canSimRunPart1(engine.phone || targetSenderSim)) continue;

    // Gate 4: checkBusinessWindowAndRateLimit()
    const senderDigits = normalizePhoneDigits(targetSenderSim);
    const usedOnSim = simSentToday.get(senderDigits) || 0;
    const windowGate = checkBusinessWindowAndRateLimit({
      now,
      simPhone: targetSenderSim,
      simSentToday: usedOnSim,
      simDailyCap: getDailyCapForSim(targetSenderSim),
      fleetSentToday: todaySent.length,
      fleetDailyCap,
    });
    if (!windowGate.passed) continue;

    // Need-To-Know Sovereign Audit (Part 1 explicitly running by MD)
    const auth = NinaLandlordCampaignService.validateNeedToKnowProtocol({
      channel: 'WHATSAPP',
      campaignId: 'camp-damac-hills-2',
      partId: 'part-1-discovery-greeting',
      recipientIdentifier: draft.recipientPhone,
      messageContent: draft.messageBody,
      senderIdentifier: engine.phone,
      currentHourGst: gstHour,
      mdApprovedRunning: true,
    });
    if (!auth.authorized) {
      log.warn(`[DH2 Part 1] Blocked by Need-To-Know for ${draft.recipientPhone}: ${auth.reason}`);
      continue;
    }

    // Gate 3: checkHumanTakeoverAndOptOutGate()
    const optOutGate = await checkHumanTakeoverAndOptOutGate(cleanTo, {
      checkSuppressedFn: checkSuppressed,
    });
    if (!optOutGate.passed) {
      const reason = optOutGate.reason || 'Global DNC opt-out active';
      ledger.entries.push({ phoneDigits: cleanTo, recipientPhone: draft.recipientPhone, senderSim: engine.phone, ownerName: draft.ownerName, cluster: draft.cluster, stage: draft.lifecycleStage, status: 'dnc_suppressed', dateGst: todayGst, timestampIso: now.toISOString(), error: reason });
      saveSentLedger(ledger, sentLogPath);
      await recordLog(buildPart1DeliveryEntry(now, cleanTo, draft, engine.phone, 'dnc_suppressed', reason));
      continue;
    }

    markGatePass(cleanTo, engine.phone);
    const activeSimsUsed = Array.from(new Set([...todaySent.map((e: any) => e.senderSim), engine.phone])).join(', ');
    const syncDay = (sent: number, failed: number) => syncSummary({ dateGst: todayGst, totalOutbound: sent + failed, deliveredSent: sent, failedBlocked: failed, activeSimsUsed });

    try {
      const preSendSim = simulatePreSendReaction({ proposedMessage: draft.messageBody, leadArchetype: 'END_USER_LANDLORD', preferredLanguage: historyCheck.detectedLanguage ?? 'EN' });
      const stressReport = runSyntheticStressTest(draft.messageBody);
      if (preSendSim.predictedReaction !== 'POSITIVE_ENGAGEMENT' || !stressReport.readyForLiveBlast) {
        log.warn(`[DH2 Part 1] Nina pre-send advisory for ${draft.recipientPhone}: sim=${preSendSim.predictedReaction} stress=${stressReport.readyForLiveBlast ? 'PASS' : 'WARN'}`);
      }
      const client = (engine as { client?: { getNumberId?: (phone: string) => Promise<unknown> } }).client;
      if (client && typeof client.getNumberId === 'function') {
        const numberId = await client.getNumberId(cleanTo).catch(() => undefined);
        if (numberId === null) {
          const reason = 'No WhatsApp account / LID for number';
          ledger.entries.push({ phoneDigits: cleanTo, recipientPhone: draft.recipientPhone, senderSim: engine.phone, ownerName: draft.ownerName, cluster: draft.cluster, stage: draft.lifecycleStage, status: 'no_whatsapp', dateGst: todayGst, timestampIso: now.toISOString(), error: reason });
          saveSentLedger(ledger, sentLogPath);
          await recordLog(buildPart1DeliveryEntry(now, cleanTo, draft, engine.phone, 'no_whatsapp', reason));
          log.info(`[DH2 Part 1] ⊘ SKIPPED ${draft.recipientPhone} (${draft.ownerName}) — ${reason}`);
          continue;
        }
      }
      await engine.sendMessage(cleanTo, draft.messageBody);
      ledger.entries.push({ phoneDigits: cleanTo, recipientPhone: draft.recipientPhone, senderSim: engine.phone, ownerName: draft.ownerName, cluster: draft.cluster, stage: draft.lifecycleStage, status: 'sent', dateGst: todayGst, timestampIso: now.toISOString() });
      saveSentLedger(ledger, sentLogPath);
      (deps.updateCompletedCount || defaultUpdateCompletedCount)(ledger.entries.filter((e: any) => e.status === 'sent').length);
      await recordLog(buildPart1DeliveryEntry(now, cleanTo, draft, engine.phone, 'sent', historyCheck.reason));
      const updatedTodaySent = todaySent.length + 1;
      await syncDay(updatedTodaySent, todayFailed.length);
      log.info(`[DH2 Part 1] ✓ SENT via ${engine.phone} -> ${draft.recipientPhone} (${draft.cluster}) | Today: ${updatedTodaySent}/${fleetDailyCap}`);
      return { action: 'sent', recipientPhone: draft.recipientPhone, senderSim: engine.phone, todaySentCount: updatedTodaySent, todayFailedCount: todayFailed.length };
    } catch (err: any) {
      const rawErr = (err instanceof Error ? err.message : String(err || '')).split('\n')[0].trim().slice(0, 120);
      const errMsg = rawErr || 'transport_send_failed';
      if (/no lid for user/i.test(errMsg)) {
        const reason = 'No WhatsApp account / LID for number';
        ledger.entries.push({ phoneDigits: cleanTo, recipientPhone: draft.recipientPhone, senderSim: engine.phone, ownerName: draft.ownerName, cluster: draft.cluster, stage: draft.lifecycleStage, status: 'no_whatsapp', dateGst: todayGst, timestampIso: now.toISOString(), error: reason });
        saveSentLedger(ledger, sentLogPath);
        await recordLog(buildPart1DeliveryEntry(now, cleanTo, draft, engine.phone, 'no_whatsapp', reason));
        log.info(`[DH2 Part 1] ⊘ SKIPPED ${draft.recipientPhone} (${draft.ownerName}) — ${reason}`);
        continue;
      }
      ledger.entries.push({ phoneDigits: cleanTo, recipientPhone: draft.recipientPhone, senderSim: engine.phone, ownerName: draft.ownerName, cluster: draft.cluster, stage: draft.lifecycleStage, status: 'failed', dateGst: todayGst, timestampIso: now.toISOString(), error: errMsg, reason: errMsg });
      saveSentLedger(ledger, sentLogPath);
      await recordLog(buildPart1DeliveryEntry(now, cleanTo, draft, engine.phone, 'error', errMsg));
      await syncDay(todaySent.length, todayFailed.length + 1);
      log.warn(`[DH2 Part 1] ✗ FAILED via ${engine.phone} -> ${draft.recipientPhone}: ${errMsg}`);
      return { action: 'failed', recipientPhone: draft.recipientPhone, senderSim: engine.phone, reason: errMsg, todaySentCount: todaySent.length, todayFailedCount: todayFailed.length + 1 };
    }
  }

  return {
    action: drafts.length === 0 ? 'skipped_no_targets' : 'skipped_no_sim',
    reason: drafts.length === 0 ? 'No remaining Part 1 drafts in vault' : 'All eligible drafts are waiting on connected affinity SIM or per-SIM daily cap',
    todaySentCount: todaySent.length,
    todayFailedCount: todayFailed.length,
  };
}
export { triggerDh2Part1TickNow, startDh2Part1LiveRunner, stopDh2Part1LiveRunner } from './dh2Part1Scheduler.js';
