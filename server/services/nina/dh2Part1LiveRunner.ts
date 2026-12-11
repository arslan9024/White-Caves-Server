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

import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from '../../utils/logger.js';
import { NinaAreaTargetManager } from './ninaAreaTargetManager.js';
import { NinaLandlordCampaignService } from './ninaLandlordCampaignService.js';
import { NINA_HUNTER_FLEET } from './ninaHunterFleetConfig.js';
import { lindaMultiSimPool, normalizePhoneDigits } from '../whatsapp/LindaMultiSimPoolService.js';
import { sessionRecoveryService } from '../whatsapp/recovery/sessionRecovery.service.js';
import { isFridayPrayerPause } from '../whatsapp/anti-ban/index.js';
import { isPhoneSuppressed, suppressPhoneOptOut } from '../whatsapp/dh2OutreachGovernanceService.js';
import { recordDeliveryLog } from '../whatsapp/dh2CampaignSequencesService.js';
import { upsertDailyCampaignSummaryRow } from '../campaign/campaignResultsSheetSync.js';
import {
  inspectLiveFleetHistoryBeforeSend,
  type NinaPreSendAnalysis,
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
export { getTodayGstDate, loadSentLedger, saveSentLedger, type Dh2SentEntry, type Dh2SentLedger };
const log = createLogger('Dh2Part1LiveRunner');

export interface Part1TickResult {
  action: 'sent' | 'skipped_paused' | 'skipped_curfew' | 'skipped_daily_cap' | 'skipped_no_targets' | 'skipped_no_sim' | 'failed';
  recipientPhone?: string;
  senderSim?: string;
  reason?: string;
  todaySentCount: number;
  todayFailedCount: number;
}

export interface Part1RunnerDeps {
  sentLogPath?: string;
  draftsPath?: string;
  isPart1Running?: () => boolean;
  updateCompletedCount?: (totalContacted: number) => void;
  getConnectedEngine?: (senderPhone: string) => { phone: string; sendMessage: (to: string, body: string) => Promise<unknown> } | null;
  isSessionRecovering?: (simPhone: string) => boolean;
  checkSuppressed?: (digits: string) => Promise<boolean>;
  suppressOptOut?: (phone: string, reason: string, meta?: { ownerName?: string; cluster?: string }) => Promise<unknown>;
  inspectLiveHistory?: (phone: string, preferredSim: string) => Promise<NinaPreSendAnalysis>;
  recordDelivery?: (entry: any) => Promise<void> | void;
  syncDailySummary?: (payload: any) => Promise<boolean>;
  nowDate?: () => Date;
}

function defaultIsPart1Running(): boolean {
  const mgr = new NinaAreaTargetManager();
  const campaigns = mgr.loadAllCampaigns();
  const dh2 = campaigns.find((c: any) => c.campaignId === 'camp-damac-hills-2');
  const part1 = dh2?.parts?.find((p: any) => p.partId === 'part-1-discovery-greeting');
  return part1?.status === 'running';
}

function defaultUpdateCompletedCount(totalContacted: number): void {
  const filePath = path.resolve(process.cwd(), 'data/campaign-workspace/area-campaign-targets.json');
  if (!fs.existsSync(filePath)) return;
  try {
    const list = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const dh2 = Array.isArray(list) ? list.find((c: any) => c.campaignId === 'camp-damac-hills-2') : null;
    if (!dh2) return;
    dh2.contactedCount = totalContacted;
    dh2.pendingCount = Math.max(0, (dh2.totalUniqueOwnersCount || 0) - totalContacted);
    const part1 = dh2.parts?.find((p: any) => p.partId === 'part-1-discovery-greeting');
    if (part1) part1.completedUnits = totalContacted;
    dh2.lastUpdated = new Date().toISOString();
    fs.writeFileSync(filePath, JSON.stringify(list, null, 2), 'utf8');
  } catch { /* non-fatal */ }
}

function defaultGetConnectedEngine(senderPhone: string) {
  const account = lindaMultiSimPool.findAccount(senderPhone);
  const eng = account ? lindaMultiSimPool.getEngineForAccount(account) : null;
  if (!account || !eng?.isConnected()) return null;
  return { phone: account.phoneNumber, sendMessage: (to: string, body: string) => eng.sendMessage(to, body) };
}

function getDailyCapForSim(simPhone: string): number {
  const clean = normalizePhoneDigits(simPhone);
  return NINA_HUNTER_FLEET.find((a: any) => a.digits === clean)?.dailyNewConvLimit ?? 12;
}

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
  const isRecovering =
    deps.isSessionRecovering ||
    ((simPhone: string) => sessionRecoveryService.isSessionRecovering(normalizePhoneDigits(simPhone)));
  const hasConnectedSim = drafts.some(
    (d) => !isRecovering(d.senderAccountPhone) && Boolean(getEngine(d.senderAccountPhone))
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
    let engine = getEngine(targetSenderSim);
    if (!engine && !historyCheck.historicLineFound) {
      const candidates = NINA_HUNTER_FLEET
        .filter((a: any) => (simSentToday.get(a.digits) || 0) < a.dailyNewConvLimit)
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
    if (!engine) continue;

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
      const preSendSim = simulatePreSendReaction({
        proposedMessage: draft.messageBody,
        leadArchetype: 'END_USER_LANDLORD',
        preferredLanguage: historyCheck.detectedLanguage ?? 'EN',
      });
      const stressReport = runSyntheticStressTest(draft.messageBody);
      if (preSendSim.predictedReaction !== 'POSITIVE_ENGAGEMENT' || !stressReport.readyForLiveBlast) {
        log.warn(`[DH2 Part 1] Nina pre-send advisory for ${draft.recipientPhone}: sim=${preSendSim.predictedReaction} stress=${stressReport.readyForLiveBlast ? 'PASS' : 'WARN'}`);
      }
      const client = (engine as any).client;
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
      const errMsg = (err instanceof Error ? err.message : String(err)).split('\n')[0].slice(0, 120);
      ledger.entries.push({ phoneDigits: cleanTo, recipientPhone: draft.recipientPhone, senderSim: engine.phone, ownerName: draft.ownerName, cluster: draft.cluster, stage: draft.lifecycleStage, status: 'failed', dateGst: todayGst, timestampIso: now.toISOString(), error: errMsg });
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

export {
  triggerDh2Part1TickNow,
  startDh2Part1LiveRunner,
  stopDh2Part1LiveRunner,
} from './dh2Part1Scheduler.js';
