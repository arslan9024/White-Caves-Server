import { type ScheduledTask } from 'node-cron';

export type CronJobId =
  | 'lead-sla-escalation'
  | 'lead-rescore-daily'
  | 'permit-checks-daily'
  | 'rent-generation-monthly'
  | 'rent-reminders-daily'
  | 'lease-expiry-reminders-daily'
  | 'henry-expiry-reminders-daily'
  | 'sitemap-weekly-refresh'
  | 'nina-style-profile-refresh'
  | 'off-hours-inbound-drain'
  | 'fleet-event-log-prune';

export interface CronJobInfo {
  id: CronJobId;
  name: string;
  cronExpression: string;
  timezone: string;
  task: ScheduledTask | null;
  lastRunAt: string | null;
  lastStatus: 'success' | 'failed' | 'skipped' | null;
  lastError: string | null;
  lastDurationMs: number | null;
  runsCount: number;
}

