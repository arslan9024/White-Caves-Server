/**
 * Inbound Dead-Letter Queue (DLQ) Service (AEG-043 / AI Resilience)
 * Persists failed inbound routing payloads for automated replay and manual inspection.
 */

import { createLogger } from '../../utils/logger.js';

const log = createLogger('InboundDLQ');

export interface DeadLetterEntry {
  id: string;
  taskId: string;
  targetAgentId: string;
  payload: Record<string, unknown>;
  error: string;
  retryCount: number;
  maxRetries: number;
  nextRetryAt: Date | null;
  createdAt: Date;
  resolvedAt: Date | null;
  status: 'PENDING' | 'RETRYING' | 'EXHAUSTED' | 'RESOLVED';
}

const MAX_RETRIES = 3;
const RETRY_BACKOFF_BASE_MS = 30_000;

/** In-memory DLQ store (should be backed by Prisma/Redis in production) */
const dlqStore: DeadLetterEntry[] = [];
let dlqCounter = 0;

/**
 * Enqueue a failed inbound routing payload into the dead-letter queue.
 */
export function enqueueDeadLetter(
  taskId: string,
  targetAgentId: string,
  payload: Record<string, unknown>,
  error: string,
): DeadLetterEntry {
  dlqCounter++;
  const entry: DeadLetterEntry = {
    id: `dlq-${dlqCounter}-${Date.now()}`,
    taskId,
    targetAgentId,
    payload,
    error,
    retryCount: 0,
    maxRetries: MAX_RETRIES,
    nextRetryAt: new Date(Date.now() + RETRY_BACKOFF_BASE_MS),
    createdAt: new Date(),
    resolvedAt: null,
    status: 'PENDING',
  };
  dlqStore.push(entry);
  log.warn(`DLQ enqueued: ${entry.id} for agent ${targetAgentId} (task ${taskId}): ${error}`);
  return entry;
}

/**
 * Get all pending DLQ entries ready for retry.
 */
export function getPendingRetries(): DeadLetterEntry[] {
  const now = new Date();
  return dlqStore.filter(
    (e: any) => (e.status === 'PENDING' || e.status === 'RETRYING') && e.nextRetryAt && e.nextRetryAt <= now,
  );
}

/**
 * Mark a DLQ entry as retrying with exponential backoff.
 */
export function markRetrying(entryId: string): DeadLetterEntry | null {
  const entry = dlqStore.find((e: any) => e.id === entryId);
  if (!entry) return null;

  entry.retryCount++;
  if (entry.retryCount >= entry.maxRetries) {
    entry.status = 'EXHAUSTED';
    entry.nextRetryAt = null;
    log.error(`DLQ entry ${entryId} EXHAUSTED after ${entry.maxRetries} retries`);
  } else {
    entry.status = 'RETRYING';
    entry.nextRetryAt = new Date(Date.now() + RETRY_BACKOFF_BASE_MS * Math.pow(2, entry.retryCount));
    log.info(`DLQ entry ${entryId} scheduled for retry #${entry.retryCount} at ${entry.nextRetryAt.toISOString()}`);
  }
  return entry;
}

/**
 * Mark a DLQ entry as resolved.
 */
export function markResolved(entryId: string): DeadLetterEntry | null {
  const entry = dlqStore.find((e: any) => e.id === entryId);
  if (!entry) return null;
  entry.status = 'RESOLVED';
  entry.resolvedAt = new Date();
  entry.nextRetryAt = null;
  log.info(`DLQ entry ${entryId} RESOLVED`);
  return entry;
}

/**
 * Get DLQ telemetry summary.
 */
export function getDLQSummary() {
  return {
    total: dlqStore.length,
    pending: dlqStore.filter((e: any) => e.status === 'PENDING').length,
    retrying: dlqStore.filter((e: any) => e.status === 'RETRYING').length,
    exhausted: dlqStore.filter((e: any) => e.status === 'EXHAUSTED').length,
    resolved: dlqStore.filter((e: any) => e.status === 'RESOLVED').length,
  };
}
