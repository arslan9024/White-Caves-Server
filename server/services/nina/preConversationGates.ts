/**
 * preConversationGates.ts
 * White Caves Real Estate LLC — Strict 4-Gate Pre-Conversation Enforcement
 *
 * Every new outbound Part 1 message MUST pass these 4 gates in order:
 *  1. validateAndNormalizeUaeJid()
 *  2. checkExistingConversationHistory()
 *  3. checkHumanTakeoverAndOptOutGate()
 *  4. checkBusinessWindowAndRateLimit()
 *
 * Logs structured telemetry: [GATE:PASS] / [GATE:BLOCK:reason]
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

import { createLogger } from '../../utils/logger.js';
import { isFridayPrayerPause } from '../whatsapp/anti-ban/index.js';
import { isPhoneSuppressed } from '../whatsapp/dh2OutreachGovernanceService.js';
import {
  classifyPhoneTarget,
  isLidJid,
  maskPhoneForLog as maskJidForLog,
  toWhatsAppJid,
} from '../../../shared/phone/index.js';
import { guessBestUaeMobileDigits } from './ninaJidCodec.fp.js';
import { ninaIdentityResolver } from './ninaIdentityResolver.service.js';
import {
  inspectLiveFleetHistoryBeforeSend,
  type NinaPreSendAnalysis,
} from './ninaPreSendConversationAnalyzer.js';

export { guessBestUaeMobileDigits };

const log = createLogger('PreConversationGates');

export interface GateResult {
  passed: boolean;
  gate: string;
  reason?: string;
  normalizedDigits?: string;
  jid?: string;
  historyAnalysis?: NinaPreSendAnalysis;
}

export interface GateTelemetryStats {
  totalChecked: number;
  passed: number;
  blocked: number;
  blockReasons: Record<string, number>;
}

const telemetry: GateTelemetryStats = {
  totalChecked: 0,
  passed: 0,
  blocked: 0,
  blockReasons: {},
};

export function getGateTelemetryStats(): GateTelemetryStats {
  return {
    ...telemetry,
    blockReasons: { ...telemetry.blockReasons },
  };
}

const GATE_BLOCK_DEDUP_TTL_MS = 60_000;
const recentGateBlocks = new Map<string, { expiresAt: number; result: GateResult }>();
const permanentInvalidFormatPhones = new Set<string>();

const gateBlockCleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [k, v] of recentGateBlocks) {
    if (v.expiresAt <= now) recentGateBlocks.delete(k);
  }
}, GATE_BLOCK_DEDUP_TTL_MS).unref();

export function stopPreConversationGateCleanup(): void {
  clearInterval(gateBlockCleanupInterval);
}

function recordGateBlock(gate: string, phone: string, reason: string, detail?: string): GateResult {
  const cacheKey = `${gate}:${phone}:${reason}`;
  if (reason === 'invalid_uae_mobile_format') {
    if (permanentInvalidFormatPhones.has(cacheKey)) {
      return { passed: false, gate, reason };
    }
    permanentInvalidFormatPhones.add(cacheKey);
  }
  const now = Date.now();
  const cached = recentGateBlocks.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.result;
  }
  telemetry.blocked += 1;
  telemetry.blockReasons[reason] = (telemetry.blockReasons[reason] || 0) + 1;
  const detailSuffix = detail ? ` ${detail}` : '';
  log.warn(`[GATE:BLOCK:${reason}] gate=${gate} target=${maskJidForLog(phone)}${detailSuffix}`);
  const result: GateResult = { passed: false, gate, reason };
  recentGateBlocks.set(cacheKey, { expiresAt: now + GATE_BLOCK_DEDUP_TTL_MS, result });
  if (recentGateBlocks.size > 500) {
    for (const [k, v] of recentGateBlocks) {
      if (v.expiresAt <= now) recentGateBlocks.delete(k);
    }
  }
  return result;
}

/**
 * Gate 1: Strict 9715XXXXXXXX format + @lid resolution + optional WhatsApp registration check (onWhatsApp).
 */
export async function validateAndNormalizeUaeJid(
  rawPhone: string,
  onWhatsAppCheck?: (jid: string) => Promise<boolean>,
  lidResolver?: (lidJid: string) => Promise<string | null>
): Promise<GateResult> {
  let targetPhone = rawPhone;
  if (isLidJid(rawPhone)) {
    const resolved = lidResolver
      ? await lidResolver(rawPhone).catch(() => null)
      : ninaIdentityResolver.resolveDisplayPhone(rawPhone);
    const isResolvedPhone = resolved && !resolved.includes('@lid') && !resolved.startsWith('[');
    if (!isResolvedPhone) {
      return recordGateBlock('validateAndNormalizeUaeJid', rawPhone, 'unmapped_lid_quarantined');
    }
    targetPhone = resolved;
  }

  const validated = classifyPhoneTarget(targetPhone);
  if (!validated.isWhatsappCallable || !validated.digits) {
    const reason =
      validated.rejectionReason ??
      (validated.classification === 'UAE_LANDLINE'
        ? 'uae_landline_not_mobile'
        : 'invalid_uae_mobile_format');
    const detail = `classification=${validated.classification} len=${targetPhone.trim().length}`;
    return recordGateBlock('validateAndNormalizeUaeJid', targetPhone, reason, detail);
  }
  const digits = validated.digits;
  const jid = validated.whatsappNetJid ?? toWhatsAppJid(digits, '@s.whatsapp.net') ?? `${digits}@s.whatsapp.net`;
  if (onWhatsAppCheck) {
    const registered = await onWhatsAppCheck(jid).catch(() => true);
    if (!registered) {
      return recordGateBlock('validateAndNormalizeUaeJid', digits, 'not_registered_on_whatsapp');
    }
  }
  return { passed: true, gate: 'validateAndNormalizeUaeJid', normalizedDigits: digits, jid };
}

export const validateAndNormalizeNinaTarget = validateAndNormalizeUaeJid;

/**
 * Gate 2: Checks prior outbound/inbound history across all WhatsApp accounts
 * to prevent duplicate cold intros.
 */
export async function checkExistingConversationHistory(
  phone: string,
  preferredSim: string,
  inspectFn = inspectLiveFleetHistoryBeforeSend
): Promise<GateResult> {
  const analysis = await inspectFn(phone, preferredSim);
  if (!analysis.approved) {
    return {
      ...recordGateBlock('checkExistingConversationHistory', phone, analysis.decision),
      historyAnalysis: analysis,
    };
  }
  return {
    passed: true,
    gate: 'checkExistingConversationHistory',
    historyAnalysis: analysis,
  };
}

/**
 * Gate 3: Blocks dispatch if optOut === true or if a human agent replied (fromMe: true)
 * within the last 30 minutes.
 */
export async function checkHumanTakeoverAndOptOutGate(
  digits: string,
  options?: {
    optOut?: boolean;
    lastHumanReplyAtMs?: number;
    nowMs?: number;
    checkSuppressedFn?: (d: string) => Promise<boolean>;
  }
): Promise<GateResult> {
  if (options?.optOut) {
    return recordGateBlock('checkHumanTakeoverAndOptOutGate', digits, 'opt_out_flag_true');
  }
  const checkSuppressed = options?.checkSuppressedFn ?? isPhoneSuppressed;
  if (await checkSuppressed(digits)) {
    return recordGateBlock('checkHumanTakeoverAndOptOutGate', digits, 'global_dnc_suppressed');
  }
  const nowMs = options?.nowMs ?? Date.now();
  const lastHumanMs = options?.lastHumanReplyAtMs ?? 0;
  const thirtyMinMs = 30 * 60 * 1000;
  if (lastHumanMs > 0 && nowMs - lastHumanMs <= thirtyMinMs) {
    return recordGateBlock('checkHumanTakeoverAndOptOutGate', digits, 'human_takeover_30m_active');
  }
  return { passed: true, gate: 'checkHumanTakeoverAndOptOutGate' };
}

/**
 * Gate 4: Enforces Dubai send window (09:00-20:30 Asia/Dubai) and per-account daily/hourly caps.
 */
const simDailyCapCache = new Map<string, string>();

function getGstDateKey(now: Date): string {
  const gstMs = now.getTime() + 4 * 60 * 60 * 1000;
  return new Date(gstMs).toISOString().slice(0, 10);
}

export function isSimDailyCapCached(simPhone: string, now: Date = new Date()): boolean {
  const cachedDate = simDailyCapCache.get(simPhone);
  if (!cachedDate) return false;
  if (cachedDate === getGstDateKey(now)) return true;
  simDailyCapCache.delete(simPhone);
  return false;
}

export function checkBusinessWindowAndRateLimit(params: {
  now?: Date;
  simPhone: string;
  simSentToday: number;
  simDailyCap: number;
  simSentThisHour?: number;
  simHourlyCap?: number;
  fleetSentToday: number;
  fleetDailyCap: number;
}): GateResult {
  const now = params.now ?? new Date();
  if (isSimDailyCapCached(params.simPhone, now)) {
    return { passed: false, gate: 'checkBusinessWindowAndRateLimit', reason: 'sim_daily_cap_reached' };
  }
  if (isFridayPrayerPause(now)) {
    return recordGateBlock('checkBusinessWindowAndRateLimit', params.simPhone, 'friday_prayer_pause');
  }
  const gstHour = (now.getUTCHours() + 4) % 24;
  const gstMin = now.getUTCMinutes();
  const inWindow =
    (gstHour > 9 || (gstHour === 9 && gstMin >= 0)) &&
    (gstHour < 20 || (gstHour === 20 && gstMin <= 30));
  if (!inWindow) {
    return recordGateBlock('checkBusinessWindowAndRateLimit', params.simPhone, 'outside_dubai_window_0900_2030');
  }
  if (params.fleetSentToday >= params.fleetDailyCap) {
    return recordGateBlock('checkBusinessWindowAndRateLimit', params.simPhone, 'fleet_daily_cap_reached');
  }
  if (params.simSentToday >= params.simDailyCap) {
    simDailyCapCache.set(params.simPhone, getGstDateKey(now));
    return recordGateBlock('checkBusinessWindowAndRateLimit', params.simPhone, 'sim_daily_cap_reached');
  }
  if (
    typeof params.simSentThisHour === 'number' &&
    typeof params.simHourlyCap === 'number' &&
    params.simSentThisHour >= params.simHourlyCap
  ) {
    return recordGateBlock('checkBusinessWindowAndRateLimit', params.simPhone, 'sim_hourly_cap_reached');
  }
  return { passed: true, gate: 'checkBusinessWindowAndRateLimit' };
}

export function markGatePass(phone: string, simPhone: string): void {
  telemetry.totalChecked += 1;
  telemetry.passed += 1;
  log.info(`[GATE:PASS] phone=${phone} sim=${simPhone}`);
}
