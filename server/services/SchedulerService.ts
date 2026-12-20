import { Prisma } from '@prisma/client';
import { prisma } from '../database.js';
import logger from '../utils/logger.js';
import { batchRescoreLeads } from './ai/leadScoringEngine.js';
import { runPermitAlertSchedulerTick } from './compliance/permitAlertScheduler.js';
import { runPropertyPermitEnforcementTick } from './compliance/propertyPermitEnforcementScheduler.js';
import { runLeadSlaEscalationTick } from './leadWorkflowService.js';
import { runHenryExpiryReminders } from './henry/expiryReminders.js';
import { learnStyleFromAllConversations } from './cobroke/ninaStyleLearner.service.js';
import cron from 'node-cron';
import { registerFleetReconcileJob } from './scheduler/fleetReconcileCron.js';
import { registerOffHoursInboundDrainJob } from './scheduler/offHoursInboundDrainCron.js';
import { registerFleetLogPruneJob } from './scheduler/fleetLogPruneCron.js';
export type { CronJobId, CronJobInfo } from './scheduler/scheduler.types.js';
import type { CronJobId, CronJobInfo } from './scheduler/scheduler.types.js';
import { generateMonthlyRentInvoices, sendRentReminders, sendLeaseExpiryReminders } from './scheduler/schedulerRentAndLeaseJobs.js';
export class SchedulerService {
  private jobs = new Map<CronJobId, CronJobInfo>();
  private started = false;

  isStarted(): boolean { return this.started; }
  getJob(id: CronJobId): CronJobInfo | undefined { return this.jobs.get(id); }

  start(): void {
    if (this.started) {
      logger.warn('[SchedulerService] already started');
      return;
    }

    this.registerLeadSlaEscalationJob();
    this.registerLeadRescoreJob();
    this.registerPermitChecksJob();
    this.registerMonthlyRentGenerationJob();
    this.registerRentRemindersJob();
    this.registerLeaseExpiryRemindersJob();
    this.scheduleTask('henry-expiry-reminders-daily', 'Henry Document Expiry Review', '15 9 * * *', 'Asia/Dubai', () => runHenryExpiryReminders());
    this.scheduleTask('nina-style-profile-refresh', 'Nina Style Profile Refresh', '0 */6 * * *', 'Asia/Dubai', async () => ({ ...(await learnStyleFromAllConversations(prisma, { limit: 2000, persist: true })) }));
    this.registerSitemapRefreshJob();
    registerFleetReconcileJob(this.jobs, this.runJob.bind(this));
    registerOffHoursInboundDrainJob(this.jobs, this.runJob.bind(this));
    registerFleetLogPruneJob(this.jobs, this.runJob.bind(this));

    this.started = true;
    logger.info(
      `[SchedulerService] started — ${this.jobs.size} jobs registered with node-cron engine`
    );
  }

  stop(): void {
    for (const [id, job] of this.jobs.entries()) {
      if (job.task) {
        try {
          job.task.stop();
          if (typeof job.task.destroy === 'function') {
            job.task.destroy();
          }
        } catch (err: any) {
          logger.warn(`[SchedulerService] error stopping task ${id}`, {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }
    this.jobs.clear();
    this.started = false;
    logger.info('[SchedulerService] stopped — all cron jobs canceled');
  }

  getStatus(): Array<Omit<CronJobInfo, 'task'>> {
    return Array.from(this.jobs.values()).map(({ task, ...status }: any) => status);
  }

  private scheduleTask(
    id: CronJobId,
    name: string,
    cronExpression: string,
    timezone: string,
    handler: () => Promise<Record<string, unknown>>
  ): void {
    const task = cron.schedule(
      cronExpression,
      async () => {
        await this.runJob(id, name, handler);
      },
      { timezone }
    );

    this.jobs.set(id, {
      id,
      name,
      cronExpression,
      timezone,
      task,
      lastRunAt: null,
      lastStatus: null,
      lastError: null,
      lastDurationMs: null,
      runsCount: 0,
    });
  }

  private registerLeadSlaEscalationJob(): void {
    this.scheduleTask(
      'lead-sla-escalation',
      'Lead SLA Escalation',
      '0 * * * *',
      'Asia/Dubai',
      async () => runLeadSlaEscalationTick()
    );
  }

  private registerLeadRescoreJob(): void {
    this.scheduleTask(
      'lead-rescore-daily',
      'Daily Lead Re-score',
      '15 1 * * *',
      'Asia/Dubai',
      async () => {
        const result = await batchRescoreLeads();
        return {
          scored: result.scored,
          total: result.total,
          upgraded: result.upgraded,
          downgraded: result.downgraded,
          durationMs: result.duration,
        };
      }
    );
  }

  private registerPermitChecksJob(): void {
    const id: CronJobId = 'permit-checks-daily';
    const cronExpression = '0 2 * * *';
    const timezone = 'Asia/Dubai';

    const task = cron.schedule(
      cronExpression,
      async () => {
        await this.runJob(id, 'daily permit checks', async () => {
          const [permitAlerts, permitEnforcement] = await Promise.all([
            runPermitAlertSchedulerTick(30),
            runPropertyPermitEnforcementTick(),
          ]);

          return {
            permitAlertsStatus: permitAlerts.status,
            permitAlertsSummary: permitAlerts.summary ?? null,
            permitEnforcementStatus: permitEnforcement.status,
            permitEnforcementSummary: permitEnforcement.summary ?? null,
          };
        });
      },
      { timezone }
    );

    this.jobs.set(id, {
      id,
      name: 'Daily Permit Checks',
      cronExpression,
      timezone,
      task,
      lastRunAt: null,
      lastStatus: null,
      lastError: null,
      lastDurationMs: null,
      runsCount: 0,
    });
  }

  private registerMonthlyRentGenerationJob(): void {
    const id: CronJobId = 'rent-generation-monthly';
    const cronExpression = '0 3 1 * *';
    const timezone = 'Asia/Dubai';

    const task = cron.schedule(
      cronExpression,
      async () => {
        await this.runJob(id, 'monthly rent invoice generation', async () => {
          return generateMonthlyRentInvoices();
        });
      },
      { timezone }
    );

    this.jobs.set(id, {
      id,
      name: 'Monthly Rent Invoice Generation',
      cronExpression,
      timezone,
      task,
      lastRunAt: null,
      lastStatus: null,
      lastError: null,
      lastDurationMs: null,
      runsCount: 0,
    });
  }

  private async runJob(
    jobId: CronJobId,
    jobName: string,
    handler: () => Promise<Record<string, unknown>>
  ) {
    const runStartedAt = new Date();
    const job = this.jobs.get(jobId);

    if (!job) {
      logger.error('[SchedulerService] attempted to run unknown job', { jobId });
      return;
    }

    try {
      const summary = await handler();
      job.lastRunAt = runStartedAt.toISOString();
      job.lastStatus = 'success';

      await this.logCronEvent('cron_job_success', `Cron job "${jobName}" completed`, {
        jobId,
        jobName,
        runStartedAt: runStartedAt.toISOString(),
        summary,
      });
    } catch (error: any) {
      job.lastRunAt = runStartedAt.toISOString();
      job.lastStatus = 'failed';
      const message = error instanceof Error ? error.message : 'Unknown scheduler error';

      logger.error('[SchedulerService] cron job failed', { jobId, jobName, error: message });
      await this.logCronEvent('cron_job_failed', `Cron job "${jobName}" failed`, {
        jobId,
        jobName,
        runStartedAt: runStartedAt.toISOString(),
        error: message,
      });
    }
  }

  private registerRentRemindersJob(): void {
    const id: CronJobId = 'rent-reminders-daily';
    const cronExpression = '0 8 * * *';
    const timezone = 'Asia/Dubai';

    const task = cron.schedule(
      cronExpression,
      async () => {
        await this.runJob(id, 'daily rent payment reminders', async () => {
          return sendRentReminders();
        });
      },
      { timezone }
    );

    this.jobs.set(id, {
      id,
      name: 'Daily Rent Payment Reminders',
      cronExpression,
      timezone,
      task,
      lastRunAt: null,
      lastStatus: null,
      lastError: null,
      lastDurationMs: null,
      runsCount: 0,
    });
  }

  private registerLeaseExpiryRemindersJob(): void {
    const id: CronJobId = 'lease-expiry-reminders-daily';
    const cronExpression = '0 9 * * *';
    const timezone = 'Asia/Dubai';

    const task = cron.schedule(
      cronExpression,
      async () => {
        await this.runJob(id, 'daily lease expiry reminders', async () => {
          return sendLeaseExpiryReminders();
        });
      },
      { timezone }
    );

    this.jobs.set(id, {
      id,
      name: 'Daily Lease Expiry Reminders',
      cronExpression,
      timezone,
      task,
      lastRunAt: null,
      lastStatus: null,
      lastError: null,
      lastDurationMs: null,
      runsCount: 0,
    });
  }

  private registerSitemapRefreshJob(): void {
    const id: CronJobId = 'sitemap-weekly-refresh';
    // Every Sunday at 02:00 Dubai time
    const cronExpression = '0 2 * * 0';
    const timezone = 'Asia/Dubai';

    const task = cron.schedule(
      cronExpression,
      async () => {
        await this.runJob(id, 'weekly sitemap refresh', async () => {
          // Sitemap is generated dynamically per request; this job logs a refresh
          // audit event so monitoring can confirm the cycle is healthy.
          logger.info('[SchedulerService] sitemap weekly refresh tick — dynamic sitemap is live');
          return { status: 'refreshed', timestamp: new Date().toISOString() };
        });
      },
      { timezone }
    );

    this.jobs.set(id, {
      id,
      name: 'Weekly Sitemap Refresh',
      cronExpression,
      timezone,
      task,
      lastRunAt: null,
      lastStatus: null,
      lastError: null,
      lastDurationMs: null,
      runsCount: 0,
    });
  }

  private async logCronEvent(
    action: string,
    description: string,
    metadata: Record<string, unknown>
  ) {
    await prisma.activity.create({
      data: {
        type: 'system',
        action,
        description,
        metadata: metadata as unknown as Prisma.InputJsonValue,
      },
    });
  }
}

export const schedulerService = new SchedulerService();

