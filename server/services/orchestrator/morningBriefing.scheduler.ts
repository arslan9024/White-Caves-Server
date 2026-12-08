/**
 * morningBriefing.scheduler.ts — OOP service (AEG-046)
 *
 * 8:00 AM Dubai Executive Morning Briefing Scheduler.
 * Aggregates overnight Linda leads, today's viewings, expiring Trakheesi
 * permits, 90-day Ejari renewal deadlines, upcoming PDC cheques, and
 * ecosystem check:limits health into a daily dashboard summary card.
 *
 * Uses node-cron for 08:00 Asia/Dubai scheduling (04:00 UTC).
 */

import { schedule as cronSchedule, type ScheduledTask } from 'node-cron';
import { prisma } from '../../database.js';
import { RupOrchestratorService } from './rupOrchestrator.service.js';

export type MorningBriefingData = {
  date: string;
  overnightLeadsCount: number;
  todayViewingsCount: number;
  expiringTrakheesiCount: number;
  expiringFormACount?: number;
  ejariRenewalsDue90DaysCount: number;
  upcomingPdcChequesCount: number;
  ecosystemLimitsHealthy: boolean;
  summaryLines: string[];
};

export type BriefingFetcher = () => Promise<
  Omit<MorningBriefingData, 'date' | 'summaryLines'>
>;

export class MorningBriefingScheduler {
  private task: ScheduledTask | null = null;
  private lastBriefing: MorningBriefingData | null = null;
  private readonly fetcher: BriefingFetcher;

  constructor(fetcher: BriefingFetcher) {
    this.fetcher = fetcher;
  }

  /** Compose human-readable summary lines from briefing data */
  private buildSummaryLines(
    data: Omit<MorningBriefingData, 'date' | 'summaryLines'>,
  ): string[] {
    return [
      `📥 Overnight Linda Leads: ${data.overnightLeadsCount}`,
      `📅 Today's Viewings: ${data.todayViewingsCount}`,
      `⚠️  Trakheesi Permits Expiring (14-Day Watchdog): ${data.expiringTrakheesiCount}`,
      `📝 Form A Agreements Expiring (14-Day Watchdog): ${data.expiringFormACount ?? 0}`,
      `📄 Ejari Renewals Due (90-Day Window): ${data.ejariRenewalsDue90DaysCount}`,
      `🏦 PDC Cheques Due This Week: ${data.upcomingPdcChequesCount}`,
      `🛡️  Ecosystem check:limits: ${data.ecosystemLimitsHealthy ? '✅ Healthy' : '❌ Oversized files detected'}`,
    ];
  }

  /** Run the briefing immediately (for testing or manual trigger) */
  async runNow(): Promise<MorningBriefingData> {
    const rawData = await this.fetcher();
    const briefing: MorningBriefingData = {
      date: new Date().toISOString().slice(0, 10),
      summaryLines: this.buildSummaryLines(rawData),
      ...rawData,
    };
    this.lastBriefing = briefing;
    return briefing;
  }

  /** Start the daily 8:00 AM Asia/Dubai cron job (04:00 UTC) */
  start(): void {
    if (this.task) return; // already running

    this.task = cronSchedule(
      '0 4 * * *',
      async () => {
        try {
          const briefing = await this.runNow();
          console.log(
            `[MorningBriefing] ${briefing.date}:\n${briefing.summaryLines.join('\n')}`,
          );
        } catch (err: any) {
          console.error('[MorningBriefing] Failed to generate briefing:', err);
        }
      },
      { timezone: 'UTC' },
    );

    console.log(
      '[MorningBriefing] Scheduled for 08:00 Asia/Dubai (04:00 UTC) daily',
    );

    const orchestrator = new RupOrchestratorService(prisma);
    this.clawbackTask = cronSchedule('*/15 * * * *', async () => {
      try {
        const res = await orchestrator.runLeadClawbackSweep();
        if (res.clawedBackLeadIds.length > 0) {
          console.log(
            `[LeadClawbackSweep] Clawed back ${res.clawedBackLeadIds.length} bounced leads to Diana`,
          );
        }
      } catch (err) {
        console.error('[LeadClawbackSweep] Error:', err);
      }
    });
  }

  private clawbackTask: ScheduledTask | null = null;

  /** Stop the cron job and release resources (zero memory leak on unmount) */
  stop(): void {
    if (this.task) {
      this.task.stop();
      this.task = null;
    }
    if (this.clawbackTask) {
      this.clawbackTask.stop();
      this.clawbackTask = null;
    }
  }

  /** Retrieve the last generated briefing */
  getLastBriefing(): MorningBriefingData | null {
    return this.lastBriefing;
  }
}
