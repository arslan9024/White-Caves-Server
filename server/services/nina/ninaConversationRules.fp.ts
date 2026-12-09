/**
 * ninaConversationRules.fp.ts
 * White Caves Real Estate LLC — Pure Functional Conversation Rules for AI Nina
 *
 * Enforces strict guardrails on every inbound/outbound lead conversation:
 * 1. Never send a duplicate message (idempotency)
 * 2. Immediate DNC / STOP opt-out respect
 * 3. Dubai quiet-hours & Friday prayer curfew
 * 4. Zero PII leakage to unauthorized senders (AEG-043-P)
 * 5. Automatic human broker escalation on Hot Lead / Deal Start / Legal-DLD queries
 *
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

import type { LeadPipelineStep } from './leadToDealPipeline.js';

export type NinaRuleViolation =
  | 'DUPLICATE_MESSAGE_BLOCKED'
  | 'SAME_DAY_GREETING_BLOCKED'
  | 'ICE_COLD_COOLDOWN_ACTIVE'
  | 'DNC_OPT_OUT_ACTIVE'
  | 'QUIET_HOURS_CURFEW'
  | 'UNAUTHORIZED_PII_REQUEST'
  | 'ESCALATE_TO_HUMAN_BROKER';

export interface NinaConversationContext {
  phoneDigits: string;
  step: LeadPipelineStep;
  alreadySentThisMessage: boolean;
  isDncSuppressed: boolean;
  withinQuietHours: boolean;
  isAuthorizedSender: boolean;
  inboundText?: string;
  isIceCold?: boolean;
  lastGreetedAt?: Date | string | null;
  cooldownDays?: number;
  nowMs?: number;
}

export interface NinaRuleDecision {
  allowOutbound: boolean;
  escalateToHuman: boolean;
  violations: NinaRuleViolation[];
  reason?: string;
}

const STOP_KEYWORDS = ['stop', 'unsubscribe', 'do not contact', 'dont message', 'remove me'];
const LEGAL_OR_DEAL_KEYWORDS = ['ejari', 'title deed', 'dld', 'contract', 'cheque', 'deposit', 'viewing today'];

export function evaluateNinaConversationRules(ctx: NinaConversationContext): NinaRuleDecision {
  const violations: NinaRuleViolation[] = [];
  const text = (ctx.inboundText || '').toLowerCase();

  if (ctx.alreadySentThisMessage) {
    violations.push('DUPLICATE_MESSAGE_BLOCKED');
  }

  if (ctx.lastGreetedAt) {
    const lastMs = new Date(ctx.lastGreetedAt).getTime();
    const nowMs = ctx.nowMs ?? Date.now();
    if (Number.isFinite(lastMs)) {
      const elapsedMs = nowMs - lastMs;
      const oneDayMs = 24 * 60 * 60 * 1000;
      if (elapsedMs < oneDayMs) {
        violations.push('SAME_DAY_GREETING_BLOCKED');
      } else if (ctx.isIceCold && ctx.step !== 'HOT_LEAD' && ctx.step !== 'DEAL_START') {
        const cooldownMs = (ctx.cooldownDays ?? 7) * oneDayMs;
        if (elapsedMs < cooldownMs) {
          violations.push('ICE_COLD_COOLDOWN_ACTIVE');
        }
      }
    }
  }

  if (ctx.isDncSuppressed || ctx.step === 'OPT_OUT_DNC' || STOP_KEYWORDS.some((k) => text.includes(k))) {
    violations.push('DNC_OPT_OUT_ACTIVE');
  }

  if (ctx.withinQuietHours) {
    violations.push('QUIET_HOURS_CURFEW');
  }

  if (!ctx.isAuthorizedSender && (text.includes('owner phone') || text.includes('passport') || text.includes('emirates id'))) {
    violations.push('UNAUTHORIZED_PII_REQUEST');
  }

  const shouldEscalate =
    ctx.step === 'HOT_LEAD' ||
    ctx.step === 'DEAL_START' ||
    LEGAL_OR_DEAL_KEYWORDS.some((k) => text.includes(k));

  if (shouldEscalate) {
    violations.push('ESCALATE_TO_HUMAN_BROKER');
  }

  const hardBlocked = violations.some(
    (v) =>
      v === 'DUPLICATE_MESSAGE_BLOCKED' ||
      v === 'SAME_DAY_GREETING_BLOCKED' ||
      v === 'ICE_COLD_COOLDOWN_ACTIVE' ||
      v === 'DNC_OPT_OUT_ACTIVE' ||
      v === 'QUIET_HOURS_CURFEW' ||
      v === 'UNAUTHORIZED_PII_REQUEST',
  );

  return {
    allowOutbound: !hardBlocked,
    escalateToHuman: shouldEscalate,
    violations,
    reason: violations.length > 0 ? violations.join(', ') : undefined,
  };
}
