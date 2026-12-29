import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  drainOffHoursInboundQueue,
  OFF_HOURS_DRAIN_CRON,
  OFF_HOURS_DRAIN_JOB_ID,
  OFF_HOURS_DRAIN_TIMEZONE,
  registerOffHoursInboundDrainJob,
} from './offHoursInboundDrainCron.js';
import { offHoursInboundQueueService } from '../whatsapp/offHoursInboundQueue.service.js';
import type { CronJobId, CronJobInfo } from './scheduler.types.js';

describe('offHoursInboundDrainCron', () => {
  beforeEach(() => {
    offHoursInboundQueueService.clearForTests();
  });

  it('registers at 08:00 and 15:00 Asia/Dubai GST', () => {
    const jobs = new Map<CronJobId, CronJobInfo>();
    const runJob = vi.fn(async () => undefined);
    registerOffHoursInboundDrainJob(jobs, runJob);

    const job = jobs.get(OFF_HOURS_DRAIN_JOB_ID);
    expect(job).toBeDefined();
    expect(job?.cronExpression).toBe(OFF_HOURS_DRAIN_CRON);
    expect(job?.cronExpression).toBe('0 8,15 * * *');
    expect(job?.timezone).toBe(OFF_HOURS_DRAIN_TIMEZONE);
    job?.task?.stop();
  });

  it('drains and dispatches due queued replies when GST window opens', async () => {
    // 2026-12-19 21:00 GST = 17:00 UTC (curfew) -> scheduled for 2026-12-20 08:00 GST (04:00 UTC)
    const curfewTime = new Date('2026-12-19T17:00:00.000Z');
    offHoursInboundQueueService.enqueue({
      phoneDigits: '971505760056',
      recipientJid: '971501234567@c.us',
      inboundBody: 'Who is this?',
      replyText: 'White Caves Real Estate LLC',
      category: 'IDENTITY_QUERY',
      messageId: 'msg-drain-1',
      now: curfewTime,
    });
    expect(offHoursInboundQueueService.getQueuedCount()).toBe(1);

    const dispatchReply = vi.fn(async () => 'DISPATCHED' as const);
    // Still in curfew at 22:00 GST (18:00 UTC)
    const curfewSummary = await drainOffHoursInboundQueue(
      new Date('2026-12-19T18:00:00.000Z'),
      { drainDue: (d) => offHoursInboundQueueService.drainDue(d), dispatchReply },
    );
    expect(curfewSummary.drainedCount).toBe(0);
    expect(offHoursInboundQueueService.getQueuedCount()).toBe(1);

    // Window opens at 08:00 GST next day (04:00 UTC)
    const openSummary = await drainOffHoursInboundQueue(
      new Date('2026-12-20T04:00:00.000Z'),
      { drainDue: (d) => offHoursInboundQueueService.drainDue(d), dispatchReply },
    );
    expect(openSummary).toEqual({
      drainedCount: 1,
      dispatchedCount: 1,
      skippedCount: 0,
      failedCount: 0,
    });
    expect(dispatchReply).toHaveBeenCalledTimes(1);
    expect(offHoursInboundQueueService.getQueuedCount()).toBe(0);
  });
});
