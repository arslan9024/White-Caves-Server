/**
 * 03:00 Asia/Dubai Daily WhatsApp Fleet Event Log 14-Day TTL Prune Cron
 * AEGIS V6.0: AEG-042 (<350 lines) | AEG-047 (zero any)
 */
import cron from 'node-cron';
import type { CronJobId, CronJobInfo } from './scheduler.types.js';
import { runFleetLogMaintenancePrune } from '../orchestrator/morningBriefing.scheduler.js';

export const FLEET_LOG_PRUNE_JOB_ID: CronJobId = 'fleet-event-log-prune';
export const FLEET_LOG_PRUNE_CRON = '0 3 * * *';
export const FLEET_LOG_PRUNE_TIMEZONE = 'Asia/Dubai';

export function registerFleetLogPruneJob(
  jobs: Map<CronJobId, CronJobInfo>,
  runJob: (id: CronJobId, label: string, fn: () => Promise<Record<string, unknown>>) => Promise<void>,
): void {
  const task = cron.schedule(
    FLEET_LOG_PRUNE_CRON,
    async () => {
      await runJob(FLEET_LOG_PRUNE_JOB_ID, 'WhatsApp Fleet Event Log 14-Day Prune', () =>
        runFleetLogMaintenancePrune(),
      );
    },
    { timezone: FLEET_LOG_PRUNE_TIMEZONE },
  );

  jobs.set(FLEET_LOG_PRUNE_JOB_ID, {
    id: FLEET_LOG_PRUNE_JOB_ID,
    name: 'WhatsApp Fleet Event Log 14-Day Prune',
    cronExpression: FLEET_LOG_PRUNE_CRON,
    timezone: FLEET_LOG_PRUNE_TIMEZONE,
    task,
    lastRunAt: null,
    lastStatus: null,
    lastError: null,
    lastDurationMs: null,
    runsCount: 0,
  });
}
