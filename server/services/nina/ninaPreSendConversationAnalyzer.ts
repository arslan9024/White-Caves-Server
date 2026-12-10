/**
 * ninaPreSendConversationAnalyzer.ts
 * White Caves Real Estate LLC — AI Nina Pre-Send Live WhatsApp Conversation Analyzer
 *
 * Inspects REAL live WhatsApp conversation history across ALL connected fleet SIMs
 * BEFORE any outbound Part 1 campaign message is dispatched:
 *  1. Hard DNC / Stop / Opt-Out / Sold / Wrong Number (any date, any SIM) -> BLOCK + Global DNC
 *  2. Already Rented / Tenanted / Occupied / Not Available (last 180 days) -> BLOCK
 *  3. Recent Outbound (14d) or Active Back-and-Forth Chat (7d) -> BLOCK (Cooldown)
 *  4. Live Account Affinity Lock -> Routes historic clients strictly to their prior SIM
 *
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

import { lindaMultiSimPool, normalizePhoneDigits } from '../whatsapp/LindaMultiSimPoolService.js';
import { PRIMARY_MASTER_PHONE } from '../whatsapp/leasingSimOutreachFormula.js';
import {
  scoreMicroIntent,
  simulatePreSendReaction,
  type MicroIntentReport,
  type PreSendSimulationResult,
} from './ninaIntelligence.js';

export interface HistoryMessageSample {
  body: string;
  isFromMe: boolean;
  timestamp: Date | string | number;
}

export interface AccountHistoryThread {
  simPhone: string;
  messages: HistoryMessageSample[];
}

export type NinaPreSendDecisionCode =
  | 'APPROVE_SEND'
  | 'BLOCK_DNC_OPT_OUT'
  | 'BLOCK_ALREADY_RENTED_OR_OCCUPIED'
  | 'BLOCK_RECENT_CONTACT_COOLDOWN'
  | 'BLOCK_DUPLICATE_PITCH';

export interface NinaPreSendAnalysis {
  approved: boolean;
  decision: NinaPreSendDecisionCode;
  shouldSuppressGlobally: boolean;
  recommendedSenderSim: string;
  historicLineFound: string | null;
  matchedPhrase?: string;
  totalPriorMessages: number;
  detectedLanguage?: 'EN' | 'AR';
  recommendedTone?: 'CONVERSATIONAL_EN' | 'FORMAL_AR';
  microIntent?: MicroIntentReport;
  preSendSimulation?: PreSendSimulationResult;
  reason: string;
}

// Rule 1: Permanent DNC / Stop / Opt-Out / Sold / Wrong Number (EN + AR)
const HARD_STOP_REGEX =
  /\b(stop|please\s+stop|unsubscribe|remove\s+me|remove\s+my\s+number|delete\s+my\s+number|don'?t\s+contact|do\s+not\s+contact|dont\s+contact|don'?t\s+message|do\s+not\s+message|dont\s+message|don'?t\s+text|do\s+not\s+text|don'?t\s+call|do\s+not\s+call|leave\s+me\s+alone|not\s+interested|no\s+thanks|no\s+thank\s+you|wrong\s+number|not\s+my\s+property|i\s+don'?t\s+own|already\s+sold|sold\s+it|i\s+sold|sold\s+my|sold\s+the|block\s+you|blocking|spam|harass|report\s+you|opt[\s-]*out|cease|never\s+message)\b|توقف|لا\s*تتواصل|لا\s*ترسل|احذف\s*رقمي|الرقم\s*غلط|غير\s*مهتم|بعتها|بعت\s*الفيلا|مباعة|بلوك/i;

// Rule 2: Already Rented / Tenanted / End-User / Not Available (EN + AR)
const NOT_AVAILABLE_REGEX =
  /\b(already\s+rented|rented\s+out|currently\s+rented|tenanted|occupied|living\s+in\s+it|self\s*use|end\s*user|not\s+for\s+rent|not\s+for\s+sale|not\s+available|renewed|under\s+lease|staying\s+there|moved\s+in)\b|مؤجرة|مؤجر|ساكن\s*فيها|غير\s*متاحة|تم\s*التأجير/i;

function toEpochMs(ts: Date | string | number | undefined): number {
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'number') return ts < 1e12 ? ts * 1000 : ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

/**
 * Pure FP Analyzer: evaluates all fetched WhatsApp threads across the fleet and decides
 * whether AI Nina approves or blocks an outbound message to this property owner.
 */
export function analyzeConversationThreads(
  threads: AccountHistoryThread[],
  preferredSenderSim: string,
  nowMs = Date.now(),
  cooldownOptions?: {
    outboundCooldownDays?: number;
    activeChatCooldownDays?: number;
    rentedBlockDays?: number;
    proposedPitch?: string;
  }
): NinaPreSendAnalysis {
  const outboundCooldownMs = (cooldownOptions?.outboundCooldownDays ?? 14) * 86_400_000;
  const activeChatCooldownMs = (cooldownOptions?.activeChatCooldownDays ?? 7) * 86_400_000;
  const rentedBlockMs = (cooldownOptions?.rentedBlockDays ?? 180) * 86_400_000;

  let totalPriorMessages = 0;
  let historicLineFound: string | null = null;
  let latestAnyMsgMs = 0;
  let latestAnySim = preferredSenderSim;
  let latestOutboundMs = 0;
  let latestOutboundSim = preferredSenderSim;
  let arabicInboundCount = 0;
  let englishInboundCount = 0;
  const normalizedProposedPitch = (cooldownOptions?.proposedPitch || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);

  const primaryDigits = normalizePhoneDigits(PRIMARY_MASTER_PHONE);

  for (const thread of threads) {
    // Ignore empty-body WhatsApp system banners (e.g. E2E encryption notices with timestamp=now)
    const msgs = (Array.isArray(thread.messages) ? thread.messages : []).filter(
      (m: any) => String(m.body || '').trim().length > 0
    );
    if (msgs.length === 0) continue;
    totalPriorMessages += msgs.length;

    // Historic non-primary line takes affinity precedence over Primary Master
    const simDigits = normalizePhoneDigits(thread.simPhone);
    if (!historicLineFound || (normalizePhoneDigits(historicLineFound) === primaryDigits && simDigits !== primaryDigits)) {
      historicLineFound = thread.simPhone;
    }

    for (const msg of msgs) {
      const body = String(msg.body || '').trim();
      const tsMs = toEpochMs(msg.timestamp);
      if (tsMs > latestAnyMsgMs) {
        latestAnyMsgMs = tsMs;
        latestAnySim = thread.simPhone;
      }
      if (msg.isFromMe && tsMs > latestOutboundMs) {
        latestOutboundMs = tsMs;
        latestOutboundSim = thread.simPhone;
      }
      if (!msg.isFromMe && body) {
        if (/[\u0600-\u06FF]/.test(body)) arabicInboundCount += 1;
        else englishInboundCount += 1;
      }
      if (
        msg.isFromMe &&
        normalizedProposedPitch.length >= 16 &&
        body.toLowerCase().replace(/\s+/g, ' ').trim().includes(normalizedProposedPitch)
      ) {
        return {
          approved: false,
          decision: 'BLOCK_DUPLICATE_PITCH',
          shouldSuppressGlobally: false,
          recommendedSenderSim: thread.simPhone,
          historicLineFound: historicLineFound || thread.simPhone,
          matchedPhrase: normalizedProposedPitch,
          totalPriorMessages,
          detectedLanguage: arabicInboundCount > englishInboundCount ? 'AR' : 'EN',
          recommendedTone: arabicInboundCount > englishInboundCount ? 'FORMAL_AR' : 'CONVERSATIONAL_EN',
          reason: `Duplicate pitch suppressed on ${thread.simPhone}`,
        };
      }

      // Rule 1: ANY inbound stop / opt-out / sold / wrong number on ANY line -> Permanent Global Block
      if (!msg.isFromMe && body) {
        const stopMatch = body.match(HARD_STOP_REGEX);
        if (stopMatch) {
          const phrase = stopMatch[0].trim();
          return {
            approved: false,
            decision: 'BLOCK_DNC_OPT_OUT',
            shouldSuppressGlobally: true,
            recommendedSenderSim: thread.simPhone,
            historicLineFound,
            matchedPhrase: phrase,
            totalPriorMessages,
            reason: `Nina History Block (DNC): Owner previously replied "${phrase}" on ${thread.simPhone}`,
          };
        }
      }
    }
  }

  // Rule 2: Already rented / tenanted / not available within the last 180 days
  for (const thread of threads) {
    for (const msg of thread.messages || []) {
      if (msg.isFromMe) continue;
      const body = String(msg.body || '').trim();
      const tsMs = toEpochMs(msg.timestamp);
      const isRecentEnough = tsMs === 0 || nowMs - tsMs <= rentedBlockMs;
      if (body && isRecentEnough) {
        const rentMatch = body.match(NOT_AVAILABLE_REGEX);
        if (rentMatch) {
          const phrase = rentMatch[0].trim();
          return {
            approved: false,
            decision: 'BLOCK_ALREADY_RENTED_OR_OCCUPIED',
            shouldSuppressGlobally: false,
            recommendedSenderSim: historicLineFound || preferredSenderSim,
            historicLineFound,
            matchedPhrase: phrase,
            totalPriorMessages,
            reason: `Nina History Block (Not Available): Owner stated "${phrase}" on ${thread.simPhone}`,
          };
        }
      }
    }
  }

  // Rule 3: Recent outbound or active conversation cooldown (avoid double-texting)
  if (latestOutboundMs > 0 && nowMs - latestOutboundMs < outboundCooldownMs) {
    const daysAgo = Math.max(0, Math.floor((nowMs - latestOutboundMs) / 86_400_000));
    return {
      approved: false,
      decision: 'BLOCK_RECENT_CONTACT_COOLDOWN',
      shouldSuppressGlobally: false,
      recommendedSenderSim: historicLineFound || latestOutboundSim,
      historicLineFound,
      totalPriorMessages,
      reason: `Nina Cooldown Block: Already messaged ${daysAgo}d ago on ${latestOutboundSim} (14d cooldown)`,
    };
  }

  if (latestAnyMsgMs > 0 && nowMs - latestAnyMsgMs < activeChatCooldownMs) {
    const daysAgo = Math.max(0, Math.floor((nowMs - latestAnyMsgMs) / 86_400_000));
    return {
      approved: false,
      decision: 'BLOCK_RECENT_CONTACT_COOLDOWN',
      shouldSuppressGlobally: false,
      recommendedSenderSim: historicLineFound || latestAnySim,
      historicLineFound,
      totalPriorMessages,
      reason: `Nina Cooldown Block: Active chat ${daysAgo}d ago on ${latestAnySim} (7d cooldown)`,
    };
  }

  // Rule 4 & 5: Cleared — lock to historic line if found, else keep preferred sender
  const resolvedSender = historicLineFound || preferredSenderSim;
  const reason =
    totalPriorMessages === 0
      ? `Nina Approved: Clean prospect (0 prior chats across ${threads.length} live lines)`
      : `Nina Approved: Historic thread on ${resolvedSender} (${totalPriorMessages} msgs, no stop/cooldown)`;

  const detectedLanguage: 'EN' | 'AR' = arabicInboundCount > englishInboundCount ? 'AR' : 'EN';
  const recommendedTone: 'CONVERSATIONAL_EN' | 'FORMAL_AR' =
    detectedLanguage === 'AR' ? 'FORMAL_AR' : 'CONVERSATIONAL_EN';

  const allInbound = threads.flatMap((t) =>
    (t.messages || []).filter((m) => !m.isFromMe && m.body?.trim())
  );
  const latestInbound = allInbound[allInbound.length - 1];
  const microIntent = latestInbound
    ? scoreMicroIntent([{ body: latestInbound.body, isFromMe: false }])
    : undefined;
  const candidateDraft = cooldownOptions?.proposedPitch;
  const preSendSimulation = candidateDraft
    ? simulatePreSendReaction({
        proposedMessage: candidateDraft,
        leadArchetype: microIntent?.tier === 'HOT' ? 'CORPORATE_BUYER' : 'LANDLORD_OWNER',
        preferredLanguage: detectedLanguage,
      })
    : undefined;

  return {
    approved: true,
    decision: 'APPROVE_SEND',
    shouldSuppressGlobally: false,
    recommendedSenderSim: resolvedSender,
    historicLineFound,
    totalPriorMessages,
    detectedLanguage,
    recommendedTone,
    microIntent,
    preSendSimulation,
    reason,
  };
}

async function fetchWithTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve: any) => {
        timer = setTimeout(() => resolve(fallback), timeoutMs);
      }),
    ]);
  } catch {
    return fallback;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Queries ALL currently connected WhatsApp lines in parallel via `engine.getConversationHistory`
 * and runs AI Nina's pre-send safety & affinity analyzer before allowing a message out.
 */
export async function inspectLiveFleetHistoryBeforeSend(
  recipientPhone: string,
  preferredSenderSim: string,
  historyLimit = 25
): Promise<NinaPreSendAnalysis> {
  const cleanDigits = normalizePhoneDigits(recipientPhone);
  const connectedAccounts = lindaMultiSimPool.listPoolAccounts().filter((a: any) => a.isConnected);

  const threads = await Promise.all(
    connectedAccounts.map(async (acc: any) => {
      const engine = lindaMultiSimPool.getEngineForAccount(acc);
      const msgs = await fetchWithTimeout(
        engine.getConversationHistory(cleanDigits, historyLimit),
        8_000,
        []
      );
      return {
        simPhone: acc.phoneNumber,
        messages: Array.isArray(msgs) ? msgs : [],
      };
    })
  );

  return analyzeConversationThreads(threads, preferredSenderSim);
}
