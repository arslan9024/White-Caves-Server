/**
 * offHoursInboundQueue.fp.ts — Pure FP Off-Hours Inbound Reply Queue & Deduplicator
 * Captures inbound WhatsApp messages received during Asia/Dubai GST curfew
 * and schedules replies for the next open dispatch window (08:00 / 15:00 GST).
 * AEG-042 (<350 lines) | AEG-043-P (masked phones) | AEG-046 (pure FP)
 */

import { evaluateLindaOutreachSchedule } from './campaigns/lindaOutreachScheduleGuard.fp.js';

export interface QueuedOffHoursReply {
  readonly id: string;
  readonly dedupeKey: string;
  readonly phoneDigits: string;
  readonly maskedRecipient: string;
  readonly recipientJid: string;
  readonly inboundBodyPreview: string;
  readonly replyText: string;
  readonly category: string;
  readonly receivedAtIso: string;
  readonly scheduledForIso: string;
  readonly reason: string;
}

export interface BuildOffHoursReplyInput {
  readonly phoneDigits: string;
  readonly recipientJid: string;
  readonly inboundBody: string;
  readonly replyText: string;
  readonly category: string;
  readonly messageId?: string;
  readonly now?: Date;
}

export function maskRecipientPhone(raw: string): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length < 4) return '***';
  return `***${digits.slice(-4)}`;
}

/**
 * Pure builder for an off-hours queued reply scheduled for the next GST window.
 */
export function buildOffHoursQueuedReply(
  input: BuildOffHoursReplyInput,
): QueuedOffHoursReply {
  const now = input.now ?? new Date(Date.now());
  const decision = evaluateLindaOutreachSchedule(now);
  const maskedRecipient = maskRecipientPhone(input.recipientJid);
  const dedupeKey = input.messageId
    ? `msg:${input.messageId}`
    : `${input.phoneDigits}:${maskedRecipient}:${input.category}:${decision.nextWindowIso}`;

  return {
    id: `ohq-${now.getTime()}-${maskedRecipient.slice(-4)}`,
    dedupeKey,
    phoneDigits: input.phoneDigits,
    maskedRecipient,
    recipientJid: input.recipientJid,
    inboundBodyPreview: String(input.inboundBody ?? '').trim().slice(0, 140),
    replyText: input.replyText,
    category: input.category,
    receivedAtIso: now.toISOString(),
    scheduledForIso: decision.nextWindowIso,
    reason: decision.reason,
  };
}

/**
 * Pure deduplicating enqueue helper: returns updated queue + whether item was added.
 */
export function enqueueOffHoursReplyPure(
  queue: readonly QueuedOffHoursReply[],
  item: QueuedOffHoursReply,
): { readonly queue: readonly QueuedOffHoursReply[]; readonly added: boolean } {
  if (queue.some((existing) => existing.dedupeKey === item.dedupeKey)) {
    return { queue, added: false };
  }
  return { queue: [...queue, item], added: true };
}

/**
 * Pure partitioner splitting due replies (scheduledForIso <= now) from pending ones.
 */
export function partitionDueOffHoursReplies(
  queue: readonly QueuedOffHoursReply[],
  now: Date = new Date(Date.now()),
): {
  readonly due: readonly QueuedOffHoursReply[];
  readonly pending: readonly QueuedOffHoursReply[];
} {
  const decision = evaluateLindaOutreachSchedule(now);
  if (!decision.allowed) {
    return { due: [], pending: queue };
  }
  const nowMs = now.getTime();
  const due: QueuedOffHoursReply[] = [];
  const pending: QueuedOffHoursReply[] = [];
  for (const item of queue) {
    const schedMs = Date.parse(item.scheduledForIso);
    if (Number.isFinite(schedMs) && schedMs <= nowMs) {
      due.push(item);
    } else {
      pending.push(item);
    }
  }
  return { due, pending };
}
