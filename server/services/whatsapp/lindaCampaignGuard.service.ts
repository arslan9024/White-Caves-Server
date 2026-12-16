/**
 * lindaCampaignGuard.service.ts — OOP Service (AEG-046)
 *
 * Enforces:
 *  - Strict campaign isolation (DH2 Part 1 vs DH2 Part 6 / imran-campaign)
 *  - 30-minute human takeover lock whenever manual replies occur
 *  - AEG-043-P privacy redaction + aiGuardrail.fp.ts on every outbound message
 */
import { applyAiGuardrail, type GuardrailResult } from '../ai/aiGuardrail.fp.js';
import { maskPhoneContact } from '../../middleware/privacySanitizer.fp.js';
import { computeDynamicQuotaDelayMs } from './quotaPacingMath.fp.js';

export const HUMAN_TAKEOVER_LOCK_MS = 30 * 60 * 1000; // 30 minutes

const AEG_043_P_INLINE_PATTERNS: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\b(doorNumber|door\s*no\.?)\s*[:=#]?\s*[A-Za-z0-9-]+/gi, replacement: 'doorNumber:[REDACTED-AEG-043-P]' },
  { pattern: /\b(plotNumber|plot\s*no\.?)\s*[:=#]?\s*[A-Za-z0-9-]+/gi, replacement: 'plotNumber:[REDACTED-AEG-043-P]' },
  { pattern: /\b(sdNumber|sd\s*no\.?)\s*[:=#]?\s*[A-Za-z0-9-]+/gi, replacement: 'sdNumber:[REDACTED-AEG-043-P]' },
  { pattern: /\b(municipalityNo|municipality\s*no\.?)\s*[:=#]?\s*[A-Za-z0-9-]+/gi, replacement: 'municipalityNo:[REDACTED-AEG-043-P]' },
  { pattern: /\b(dewaPremiseNo|dewa\s*premise\s*no\.?)\s*[:=#]?\s*[A-Za-z0-9-]+/gi, replacement: 'dewaPremiseNo:[REDACTED-AEG-043-P]' },
];

export interface OutboundValidationResult {
  allowed: boolean;
  sanitizedMessage: string;
  guardrail: GuardrailResult;
  reason?: string;
}

export class LindaCampaignGuardService {
  private readonly takeoverLocks = new Map<string, number>();
  private readonly lanePacing = new Map<string, { lastDispatchAtMs: number; nextEligibleAtMs: number }>();

  private buildLockKey(campaignId: string, normalizedPhone: string): string {
    return `${this.normalizeCampaignScope(campaignId)}::${normalizedPhone}`;
  }

  normalizeCampaignScope(campaignId?: string): string {
    const raw = (campaignId || 'dh2-part-1').trim().toLowerCase();
    if (raw.includes('part-6') || raw.includes('part6') || raw.includes('imran')) {
      return 'imran-campaign';
    }
    return raw;
  }

  isImranCampaign(campaignId?: string): boolean {
    return this.normalizeCampaignScope(campaignId) === 'imran-campaign';
  }

  recordManualReply(campaignId: string, normalizedPhone: string, nowMs = Date.now()): number {
    const expiresAt = nowMs + HUMAN_TAKEOVER_LOCK_MS;
    this.takeoverLocks.set(this.buildLockKey(campaignId, normalizedPhone), expiresAt);
    return expiresAt;
  }

  isHumanTakeoverActive(campaignId: string, normalizedPhone: string, nowMs = Date.now()): boolean {
    const key = this.buildLockKey(campaignId, normalizedPhone);
    const expiresAt = this.takeoverLocks.get(key);
    if (!expiresAt) return false;
    if (nowMs >= expiresAt) {
      this.takeoverLocks.delete(key);
      return false;
    }
    return true;
  }

  getRemainingTakeoverMs(campaignId: string, normalizedPhone: string, nowMs = Date.now()): number {
    const key = this.buildLockKey(campaignId, normalizedPhone);
    const expiresAt = this.takeoverLocks.get(key);
    if (!expiresAt || nowMs >= expiresAt) return 0;
    return expiresAt - nowMs;
  }

  clearTakeoverLocks(): void {
    this.takeoverLocks.clear();
  }

  redactAeg043pText(text: string): string {
    let redacted = text;
    for (const rule of AEG_043_P_INLINE_PATTERNS) {
      redacted = redacted.replace(rule.pattern, rule.replacement);
    }
    // Mask unmasked UAE mobile numbers in text if any appear
    redacted = redacted.replace(/\b(?:\+?971|0)5[024568]\d{7}\b/g, (match: any) => {
      return maskPhoneContact(match) ?? '****';
    });
    return redacted;
  }

  validateOutboundMessage(
    campaignId: string,
    normalizedPhone: string,
    rawMessage: string,
    nowMs = Date.now()
  ): OutboundValidationResult {
    if (this.isHumanTakeoverActive(campaignId, normalizedPhone, nowMs)) {
      return {
        allowed: false,
        sanitizedMessage: rawMessage,
        guardrail: {
          sanitizedMessage: rawMessage,
          blocked: true,
          triggerHumanTakeover: true,
          violations: ['HUMAN_TAKEOVER_LOCK_ACTIVE'],
        },
        reason: '30-minute human takeover lock active',
      };
    }

    const privacyMasked = this.redactAeg043pText(rawMessage);
    const guardrail = applyAiGuardrail(privacyMasked);
    if (guardrail.triggerHumanTakeover) {
      this.recordManualReply(campaignId, normalizedPhone, nowMs);
    }

    return {
      allowed: true,
      sanitizedMessage: guardrail.sanitizedMessage,
      guardrail,
    };
  }

  isLaneEligible(laneKey: string, nowMs = Date.now()): boolean {
    const state = this.lanePacing.get(laneKey);
    if (!state) return true;
    return nowMs >= state.nextEligibleAtMs;
  }

  getNextEligibleAtMs(laneKey: string): number {
    return this.lanePacing.get(laneKey)?.nextEligibleAtMs ?? 0;
  }

  setLaneSleepUntil(laneKey: string, nextEligibleAtMs: number, nowMs = Date.now()): void {
    const existing = this.lanePacing.get(laneKey);
    this.lanePacing.set(laneKey, {
      lastDispatchAtMs: existing?.lastDispatchAtMs ?? nowMs,
      nextEligibleAtMs: Math.max(existing?.nextEligibleAtMs ?? 0, nextEligibleAtMs),
    });
  }

  recordLaneDispatch(params: {
    laneKey: string;
    dailyQuota: number;
    sentToday: number;
    probationMultiplier?: number;
    nowMs?: number;
  }): { nextEligibleAtMs: number; jitteredDelayMs: number; baseDelayMs: number } {
    const nowMs = params.nowMs ?? Date.now();
    const pacing = computeDynamicQuotaDelayMs({
      nowMs,
      curfewEndHourGst: 19,
      curfewEndMinuteGst: 30,
      dailyQuota: params.dailyQuota,
      sentToday: params.sentToday,
      probationMultiplier: params.probationMultiplier,
    });
    const nextEligibleAtMs = nowMs + pacing.jitteredDelayMs;
    this.lanePacing.set(params.laneKey, {
      lastDispatchAtMs: nowMs,
      nextEligibleAtMs,
    });
    return {
      nextEligibleAtMs,
      jitteredDelayMs: pacing.jitteredDelayMs,
      baseDelayMs: pacing.baseDelayMs,
    };
  }

  clearLanePacing(): void {
    this.lanePacing.clear();
  }
}

export const lindaCampaignGuard = new LindaCampaignGuardService();
