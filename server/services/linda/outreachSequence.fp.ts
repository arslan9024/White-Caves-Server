/**
 * Pure FP 3-Step Reply-Gated Outreach State Machine (AEG-046 / AEG-043-P)
 *
 * Stages:
 *   PENDING -> GREETING_SENT -> ICEBREAKER_SENT -> ENGAGED_REPLIED -> QUALIFYING_RENT_OR_SALE | OPTED_OUT
 *
 * Step 1 (buildGreetingMessage): Standalone greeting (lead name + main area/cluster only; zero unit/plot numbers, zero branding, zero rent/sale).
 * Step 2 (buildIceBreakerMessage): Standalone conversational ice-breaker (never merged with Step 1, zero rent/sale).
 * Step 3 (buildRentOrSaleInquiryMessage): Strictly blocked until inboundReplyCount >= 1 AND positive/neutral intent confirmed.
 */

export type OutreachStage =
  | 'PENDING'
  | 'GREETING_SENT'
  | 'ICEBREAKER_SENT'
  | 'ENGAGED_REPLIED'
  | 'QUALIFYING_RENT_OR_SALE'
  | 'OPTED_OUT';

export type ReplyIntent = 'POSITIVE' | 'NEUTRAL' | 'OPT_OUT' | 'WRONG_NUMBER';

export interface OutreachContext {
  leadName?: string | null;
  area?: string | null;
  stage: OutreachStage;
  inboundReplyCount: number;
  lastReplyText?: string | null;
  ninaIntent?: ReplyIntent | null;
}

const OPT_OUT_PATTERNS = [
  /\bstop\b/i,
  /\bunsubscribe\b/i,
  /\bwrong number\b/i,
  /\bnot interested\b/i,
  /\bdon'?t contact\b/i,
  /\bremove me\b/i,
];

function sanitizeLeadName(name?: string | null): string {
  const cleaned = (name ?? '').trim().split(/\s+/)[0] ?? '';
  return cleaned && cleaned.length >= 2 ? cleaned : 'there';
}

function sanitizeArea(area?: string | null): string {
  const cleaned = (area ?? '').trim();
  return cleaned || 'Dubai';
}

export function buildGreetingMessage(ctx: Pick<OutreachContext, 'leadName' | 'area'>): string {
  const name = sanitizeLeadName(ctx.leadName);
  const area = sanitizeArea(ctx.area);
  return `Hi ${name}, hope your day is going well! Reaching out regarding ${area}.`;
}

export function buildIceBreakerMessage(ctx: Pick<OutreachContext, 'area'>): string {
  const area = sanitizeArea(ctx.area);
  return `Quick check-in — are you still looking at options around ${area} this month?`;
}

export function evaluateReplyEngagement(
  replyText?: string | null,
  ninaIntent?: ReplyIntent | null
): { engaged: boolean; optOut: boolean; intent: ReplyIntent } {
  const text = (replyText ?? '').trim();
  if (ninaIntent === 'OPT_OUT' || ninaIntent === 'WRONG_NUMBER') {
    return { engaged: false, optOut: true, intent: ninaIntent };
  }
  if (OPT_OUT_PATTERNS.some((re) => re.test(text))) {
    const intent: ReplyIntent = /wrong number/i.test(text) ? 'WRONG_NUMBER' : 'OPT_OUT';
    return { engaged: false, optOut: true, intent };
  }
  if (ninaIntent === 'POSITIVE' || ninaIntent === 'NEUTRAL') {
    return { engaged: true, optOut: false, intent: ninaIntent };
  }
  if (text.length > 0) {
    return { engaged: true, optOut: false, intent: 'NEUTRAL' };
  }
  return { engaged: false, optOut: false, intent: 'NEUTRAL' };
}

export function canSendRentOrSaleInquiry(ctx: OutreachContext): {
  allowed: boolean;
  reason?: string;
} {
  if (ctx.stage === 'OPTED_OUT') {
    return { allowed: false, reason: 'opted_out' };
  }
  if (ctx.inboundReplyCount < 1) {
    return { allowed: false, reason: 'awaiting_inbound_reply' };
  }
  const evaluation = evaluateReplyEngagement(ctx.lastReplyText, ctx.ninaIntent);
  if (evaluation.optOut) {
    return { allowed: false, reason: `halted_${evaluation.intent.toLowerCase()}` };
  }
  if (!evaluation.engaged) {
    return { allowed: false, reason: 'reply_not_engaged' };
  }
  return { allowed: true };
}

export function buildRentOrSaleInquiryMessage(ctx: OutreachContext): {
  allowed: boolean;
  message?: string;
  reason?: string;
} {
  const gate = canSendRentOrSaleInquiry(ctx);
  if (!gate.allowed) {
    return { allowed: false, reason: gate.reason };
  }
  const area = sanitizeArea(ctx.area);
  return {
    allowed: true,
    message: `Great to hear back! Are you looking to rent or buy in ${area}?`,
  };
}

export function transitionOutreachStage(
  current: OutreachStage,
  event: 'GREETING_DISPATCHED' | 'ICEBREAKER_DISPATCHED' | 'INBOUND_REPLY' | 'QUALIFY_DISPATCHED' | 'OPT_OUT'
): OutreachStage {
  if (current === 'OPTED_OUT' || event === 'OPT_OUT') return 'OPTED_OUT';
  switch (event) {
    case 'GREETING_DISPATCHED':
      return current === 'PENDING' ? 'GREETING_SENT' : current;
    case 'ICEBREAKER_DISPATCHED':
      return current === 'GREETING_SENT' ? 'ICEBREAKER_SENT' : current;
    case 'INBOUND_REPLY':
      return current === 'GREETING_SENT' || current === 'ICEBREAKER_SENT' ? 'ENGAGED_REPLIED' : current;
    case 'QUALIFY_DISPATCHED':
      return current === 'ENGAGED_REPLIED' ? 'QUALIFYING_RENT_OR_SALE' : current;
    default:
      return current;
  }
}
