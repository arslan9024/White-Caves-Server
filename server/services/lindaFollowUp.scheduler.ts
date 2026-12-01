/**
 * 2-Hour Post-Viewing Linda Feedback Follow-Up Scheduler (Fix 61)
 */
export interface CompletedViewingRecord {
  viewingId: string;
  leadPhone: string;
  leadName: string;
  propertyTitle: string;
  completedAtIso: string;
  feedbackSent: boolean;
}

export interface LindaFollowUpJob {
  viewingId: string;
  leadPhone: string;
  message: string;
  dueAtIso: string;
}

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

export class LindaFollowUpScheduler {
  collectDueFollowUps(
    viewings: readonly CompletedViewingRecord[],
    now: Date = new Date()
  ): LindaFollowUpJob[] {
    const jobs: LindaFollowUpJob[] = [];
    for (const v of viewings) {
      if (v.feedbackSent) continue;
      const completedMs = new Date(v.completedAtIso).getTime();
      const dueMs = completedMs + TWO_HOURS_MS;
      if (now.getTime() >= dueMs) {
        jobs.push({
          viewingId: v.viewingId,
          leadPhone: v.leadPhone,
          dueAtIso: new Date(dueMs).toISOString(),
          message: `Hi ${v.leadName}, this is Linda from White Caves Real Estate. How did you find the viewing of ${v.propertyTitle} earlier today?`,
        });
      }
    }
    return jobs;
  }
}
