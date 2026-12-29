import { describe, expect, it } from 'vitest';
import {
  buildOffHoursQueuedReply,
  enqueueOffHoursReplyPure,
  partitionDueOffHoursReplies,
} from './offHoursInboundQueue.fp.js';

describe('offHoursInboundQueue.fp', () => {
  // 22:30 GST = 18:30 UTC (curfew)
  const nightCurfew = new Date('2026-12-18T18:30:00.000Z');
  // Next day 08:05 GST = 04:05 UTC (active window)
  const nextMorningActive = new Date('2026-12-19T04:05:00.000Z');

  it('schedules off-hours inbound replies for 08:00 AM GST and masks recipient', () => {
    const item = buildOffHoursQueuedReply({
      phoneDigits: '971505760056',
      recipientJid: '971501234567@c.us',
      inboundBody: 'Who is this?',
      replyText: 'Locked identity reply',
      category: 'IDENTITY_QUERY',
      messageId: 'wamid-1',
      now: nightCurfew,
    });

    expect(item.maskedRecipient).toBe('***4567');
    expect(item.scheduledForIso).toBe('2026-12-19T04:00:00.000Z'); // 08:00 GST
  });

  it('deduplicates repeated inbound message IDs', () => {
    const item = buildOffHoursQueuedReply({
      phoneDigits: '971505760056',
      recipientJid: '971501234567@c.us',
      inboundBody: 'Hello',
      replyText: 'Reply',
      category: 'IDENTITY_QUERY',
      messageId: 'wamid-dup',
      now: nightCurfew,
    });

    const first = enqueueOffHoursReplyPure([], item);
    expect(first.added).toBe(true);
    expect(first.queue).toHaveLength(1);

    const second = enqueueOffHoursReplyPure(first.queue, item);
    expect(second.added).toBe(false);
    expect(second.queue).toHaveLength(1);
  });

  it('holds queued replies during curfew and releases them at 08:00 AM GST', () => {
    const item = buildOffHoursQueuedReply({
      phoneDigits: '971505760056',
      recipientJid: '971501234567@c.us',
      inboundBody: 'Available?',
      replyText: 'Reply',
      category: 'IDENTITY_QUERY',
      messageId: 'wamid-2',
      now: nightCurfew,
    });

    const duringCurfew = partitionDueOffHoursReplies([item], nightCurfew);
    expect(duringCurfew.due).toHaveLength(0);
    expect(duringCurfew.pending).toHaveLength(1);

    const inMorning = partitionDueOffHoursReplies([item], nextMorningActive);
    expect(inMorning.due).toHaveLength(1);
    expect(inMorning.pending).toHaveLength(0);
  });
});
