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
import { normalizePhoneDigits } from '../whatsapp/LindaMultiSimPoolService.js';
import { isFridayPrayerPause } from '../whatsapp/anti-ban/index.js';
import { isPhoneSuppressed } from '../whatsapp/dh2OutreachGovernanceService.js';
import {
  inspectLiveFleetHistoryBeforeSend,
  type NinaPreSendAnalysis,
} from './ninaPreSendConversationAnalyzer.js';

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

function recordGateBlock(gate: string, phone: string, reason: string): GateResult {
  telemetry.blocked += 1;
  telemetry.blockReasons[reason] = (telemetry.blockReasons[reason] || 0) + 1;
  log.warn(`[GATE:BLOCK:${reason}] gate=${gate} phone=${phone}`);
  return { passed: false, gate, reason };
}

/**
 * Attempts to extract and normalize the best working UAE mobile number (9715XXXXXXXX)
 * from messy formats (00971..., 05..., 5..., or multi-number strings separated by / , ; |).
 */
export function guessBestUaeMobileDigits(rawPhone: string): string | null {
  const candidates = String(rawPhone || '')
    .split(/[/,;|]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  for (const candidate of candidates) {
    let digits = normalizePhoneDigits(candidate);
    if (digits.startsWith('00')) {
      digits = digits.slice(2);
    }
    if (/^05\d{8}$/.test(digits)) {
      digits = `971${digits.slice(1)}`;
    } else if (/^5\d{8}$/.test(digits)) {
      digits = `971${digits}`;
    }
    if (/^9715\d{8}$/.test(digits)) {
      return digits;
    }
  }
  return null;
}

/**
 * Gate 1: Strict 9715XXXXXXXX format + optional WhatsApp registration check (onWhatsApp).
 */
export async function validateAndNormalizeUaeJid(
  rawPhone: string,
  onWhatsAppCheck?: (jid: string) => Promise<boolean>
): Promise<GateResult> {
  const digits = guessBestUaeMobileDigits(rawPhone);
  if (!digits) {
    return recordGateBlock('validateAndNormalizeUaeJid', rawPhone, 'invalid_uae_mobile_format');
  }
  const jid = `${digits}@s.whatsapp.net`;
  if (onWhatsAppCheck) {
    const registered = await onWhatsAppCheck(jid).catch(() => true);
    if (!registered) {
      return recordGateBlock('validateAndNormalizeUaeJid', digits, 'not_registered_on_whatsapp');
    }
  }
  return { passed: true, gate: 'validateAndNormalizeUaeJid', normalizedDigits: digits, jid };
}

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
