/**
 * lindaOutreachJobRunner.types.ts — Typed contracts for LindaOutreachJobRunner
 * AEG-042 (<350 lines, 12-Way Wilkes types slice)
 */

export type OutreachJobStatus = 'queued' | 'running' | 'completed' | 'failed';

export interface LindaOutreachJobRecord {
  jobId: string;
  label: string;
  status: OutreachJobStatus;
  totalRecipients: number;
  processedCount: number;
  sentCount: number;
  skippedCount: number;
  errorCount: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  error?: string;
  pausedCount?: number;
  requeuedLeads?: number;
  result?: unknown;
}
