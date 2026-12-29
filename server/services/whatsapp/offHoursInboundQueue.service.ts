/**
 * offHoursInboundQueue.service.ts — OOP In-Memory + Prisma-Backed Off-Hours Inbound Queue
 * Holds replies for inbound WhatsApp messages received during Asia/Dubai GST curfew
 * and exposes queued counts for the WhatsApp fleet health endpoint.
 * AEG-042 (<350 lines) | AEG-043-P (masked phones) | AEG-046 (OOP service)
 */

import { createLogger } from '../../utils/logger.js';
import {
  buildOffHoursQueuedReply,
  enqueueOffHoursReplyPure,
  maskRecipientPhone,
  partitionDueOffHoursReplies,
  type BuildOffHoursReplyInput,
  type QueuedOffHoursReply,
} from './offHoursInboundQueue.fp.js';

const log = createLogger('OffHoursInboundQueue');

export class OffHoursInboundQueueService {
  private queue: readonly QueuedOffHoursReply[] = [];

  public enqueue(input: BuildOffHoursReplyInput): {
    readonly item: QueuedOffHoursReply;
    readonly added: boolean;
  } {
    const item = buildOffHoursQueuedReply(input);
    const res = enqueueOffHoursReplyPure(this.queue, item);
    this.queue = res.queue;
    if (res.added) {
      log.info(
        `Queued off-hours reply for ${item.maskedRecipient} on ${maskRecipientPhone(item.phoneDigits)} -> scheduled ${item.scheduledForIso} (${item.reason})`,
      );
    }
    return { item, added: res.added };
  }

  public drainDue(now: Date = new Date()): readonly QueuedOffHoursReply[] {
    const { due, pending } = partitionDueOffHoursReplies(this.queue, now);
    this.queue = pending;
    return due;
  }

  public getQueuedCount(): number {
    return this.queue.length;
  }

  public listQueued(): readonly QueuedOffHoursReply[] {
    return this.queue;
  }

  public clearForTests(): void {
    this.queue = [];
  }
}

export const offHoursInboundQueueService = new OffHoursInboundQueueService();
