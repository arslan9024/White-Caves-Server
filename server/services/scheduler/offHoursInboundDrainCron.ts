/**
 * 08:00 / 15:00 Asia/Dubai GST Off-Hours Inbound Reply Drain Cron
 * Drains `offHoursInboundQueueService.drainDue()` when the active GST window opens
 * and dispatches queued replies via the active WhatsApp engine.
 * AEGIS V6.0: AEG-042 (<350 lines) | AEG-043-P (masked logs) | AEG-047 (zero any)
 */
import cron from 'node-cron';
import logger from '../../utils/logger.js';
import type { CronJobId, CronJobInfo } from './scheduler.types.js';
import { offHoursInboundQueueService } from '../whatsapp/offHoursInboundQueue.service.js';
import type { QueuedOffHoursReply } from '../whatsapp/offHoursInboundQueue.fp.js';
import { lindaMultiSimPool } from '../whatsapp/LindaMultiSimPoolService.js';

export const OFF_HOURS_DRAIN_JOB_ID: CronJobId = 'off-hours-inbound-drain';
export const OFF_HOURS_DRAIN_CRON = '0 8,15 * * *';
export const OFF_HOURS_DRAIN_TIMEZONE = 'Asia/Dubai';

export interface OffHoursDrainSummary extends Record<string, unknown> {
  readonly drainedCount: number;
  readonly dispatchedCount: number;
  readonly skippedCount: number;
  readonly failedCount: number;
}

export interface OffHoursDrainDeps {
  readonly drainDue: (now?: Date) => readonly QueuedOffHoursReply[];
  readonly dispatchReply: (item: QueuedOffHoursReply) => Promise<'DISPATCHED' | 'SKIPPED'>;
}

async function defaultDispatchReply(item: QueuedOffHoursReply): Promise<'DISPATCHED' | 'SKIPPED'> {
  const pool = lindaMultiSimPool as unknown as {
    accounts?: ReadonlyArray<{ id: string; phoneNumber?: string }>;
    getEngineForAccount?: (account: { id: string; phoneNumber?: string }) => {
      sendMessage?: (jid: string, text: string) => Promise<unknown>;
    } | null;
  };
  const itemDigits = String(item.phoneDigits ?? '').replace(/\D/g, '');
  const account = pool.accounts?.find(
    (acc) => acc.id === item.phoneDigits || acc.phoneNumber?.replace(/\D/g, '') === itemDigits,
  );
  const engine = account ? pool.getEngineForAccount?.(account) : null;
  if (!engine?.sendMessage) {
    logger.warn(
      `[OffHoursDrainCron] Engine unavailable for ${item.phoneDigits}; skipped reply to ${item.maskedRecipient}`,
    );
    return 'SKIPPED';
  }
  await engine.sendMessage(item.recipientJid, item.replyText);
  return 'DISPATCHED';
}

export async function drainOffHoursInboundQueue(
  now: Date = new Date(),
  deps: OffHoursDrainDeps = {
    drainDue: (d) => offHoursInboundQueueService.drainDue(d),
    dispatchReply: defaultDispatchReply,
  },
): Promise<OffHoursDrainSummary> {
  const due = deps.drainDue(now);
  let dispatchedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (const item of due) {
    try {
      const outcome = await deps.dispatchReply(item);
      if (outcome === 'DISPATCHED') {
        dispatchedCount += 1;
        logger.info(
          `[OffHoursDrainCron] Dispatched queued ${item.category} reply to ${item.maskedRecipient} on ${item.phoneDigits}`,
        );
      } else {
        skippedCount += 1;
      }
    } catch (err) {
      failedCount += 1;
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn(
        `[OffHoursDrainCron] Failed dispatching reply to ${item.maskedRecipient} on ${item.phoneDigits}: ${msg}`,
      );
    }
  }

  return {
    drainedCount: due.length,
    dispatchedCount,
    skippedCount,
    failedCount,
  };
}

export function registerOffHoursInboundDrainJob(
  jobs: Map<CronJobId, CronJobInfo>,
  runJob: (id: CronJobId, label: string, fn: () => Promise<Record<string, unknown>>) => Promise<void>,
): void {
  const task = cron.schedule(
    OFF_HOURS_DRAIN_CRON,
    async () => {
      await runJob(OFF_HOURS_DRAIN_JOB_ID, 'Off-Hours Inbound Reply Drain', () =>
        drainOffHoursInboundQueue(),
      );
    },
    { timezone: OFF_HOURS_DRAIN_TIMEZONE },
  );

  jobs.set(OFF_HOURS_DRAIN_JOB_ID, {
    id: OFF_HOURS_DRAIN_JOB_ID,
    name: 'Off-Hours Inbound Reply Drain (08:00 / 15:00 GST)',
    cronExpression: OFF_HOURS_DRAIN_CRON,
    timezone: OFF_HOURS_DRAIN_TIMEZONE,
    task,
    lastRunAt: null,
    lastStatus: null,
    lastError: null,
    lastDurationMs: null,
    runsCount: 0,
  });
}
