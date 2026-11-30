/**
 * morningBriefing.scheduler.ts — OOP service (AEG-046)
 *
 * 8:00 AM Dubai Executive Morning Briefing Scheduler.
 * Aggregates overnight Linda leads, today's viewings, expiring Trakheesi
 * permits, 90-day Ejari renewal deadlines, upcoming PDC cheques, and
 * ecosystem check:limits health into a daily dashboard summary card.
 *
 * Uses node-cron for 08:00 Asia/Dubai scheduling.
 */

import cron from 'node-cron';

export type MorningBriefingData = {
  date: string;
  overnightLeadsCount: number;
  todayViewingsCount: number;
  expiringTrakheesiCount: number;
  ejariRenewalsDue90DaysCount: number;
  upcomingPdcChequesCount: number;
  ecosystemLimitsHealthy: boolean;
  summaryLines: string[];
};

export type BriefingFetcher = () => Promise<Omit<MorningBriefingData, 'date' | 'summaryLines'>>;

export class MorningBriefingScheduler {
  private task: cron.ScheduledTask | null = null;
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
      `⚠️ Trakheesi Permits Expiring Soon: ${data.expiringTrakheesiCount}`,
      `📄 Ejari Renewals Due (90-Day Window): ${data.ejariRenewalsDue90DaysCount}`,
      `🏦 PDC Cheques Due This Week: ${data.upcomingPdcChequesCount}`,
      `🛡️ Ecosystem check:limits: ${data.ecosystemLimitsHealthy ? '✅ Healthy' : '❌ Oversized files detected'}`,
    ];
  }

  /** Run the briefing immediately (useful for testing or manual trigger) */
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

  /** Start the daily 8:00 AM Asia/Dubai cron job */
  start(): void {
    if (this.task) return; // already running

    // Cron: every day at 08:00 Asia/Dubai (UTC+4 = 04:00 UTC)
    this.task = cron.schedule(
      '0 4 * * *',
      async () => {
        try {
          const briefing = await this.runNow();
          console.log(
            `[MorningBriefing] ${briefing.date}:\n${briefing.summaryLines.join('\n')}`,
          );
        } catch (err) {
          console.error('[MorningBriefing] Failed to generate briefing:', err);
        }
      },
      { timezone: 'UTC' },
    );

    console.log(
      '[MorningBriefing] Scheduled for 08:00 Asia/Dubai (04:00 UTC) daily',
    );
  }

  /** Stop the cron job and release resources (zero memory leak on unmount) */
  stop(): void {
    if (this.task) {
      this.task.stop();
      this.task = null;
    }
  }

  /** Retrieve the last generated briefing */
  getLastBriefing(): MorningBriefingData | null {
    return this.lastBriefing;
  }
}
