/**
 * leadMigration.scheduler.ts — Daily off-peak (02:00 Asia/Dubai) scheduled lead migration.
 * Uses an in-memory lock so concurrent runs cannot overlap.
 * AEG-042 (<350 lines)
 */
import { leadMigrationService } from './leadMigration.service.js';
import type { RawHistoricalLead } from './leadMigration.fp.js';

let isScheduledRunActive = false;
let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let lastRunDubaiDateKey: string | null = null;

export function getDubaiHourAndDateKey(utcDate: Date = new Date()): { hour: number; dateKey: string } {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dubai',
      hour: '2-digit',
      hour12: false,
    }).format(utcDate),
  );
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dubai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(utcDate);
  return { hour, dateKey };
}

export async function runScheduledLeadMigration(
  loadPendingLeads: () => Promise<RawHistoricalLead[]> = async () => [],
): Promise<{ executed: boolean; reason?: string }> {
  if (isScheduledRunActive) {
    return { executed: false, reason: 'LOCKED' };
  }
  isScheduledRunActive = true;
  try {
    const leads = await loadPendingLeads();
    if (leads.length > 0) {
      await leadMigrationService.ingestBatch(leads, { dryRun: false });
    }
    return { executed: true };
  } finally {
    isScheduledRunActive = false;
  }
}

export function startLeadMigrationScheduler(
  loadPendingLeads: () => Promise<RawHistoricalLead[]> = async () => [],
): void {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    const { hour, dateKey } = getDubaiHourAndDateKey();
    if (hour === 2 && lastRunDubaiDateKey !== dateKey) {
      lastRunDubaiDateKey = dateKey;
      void runScheduledLeadMigration(loadPendingLeads).catch((err) => {
        console.error('[LeadMigrationScheduler] Scheduled run failed:', err instanceof Error ? err.message : 'Unknown');
      });
    }
  }, 15 * 60 * 1000);
}

export function stopLeadMigrationScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
