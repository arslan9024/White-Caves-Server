/**
 * dh2TransientRequeue.service.ts
 * Controlled DH2 Part 1 transient failure re-queue service.
 * Partitions permanent vs transient failures via dh2FailureClassifier.fp.ts,
 * enforces a minimum connected Hunter SIM gate (>= 2), and computes exponential
 * backoff delays for paced batch re-queuing.
 *
 * Standard: AEG-042 (< 350 lines), AEG-046 (Hybrid OOP/FP).
 */

import { loadSentLedger, type Dh2SentEntry } from '../nina/dh2Part1SentLedger.js';
import {
  computeRetryBackoffMs,
  partitionDh2Failures,
} from './dh2FailureClassifier.fp.js';
import { lindaMultiSimPool } from './LindaMultiSimPoolService.js';
import { executeLindaOutreachHelper } from './lindaCampaignExecutor.js';

export const DH2_PART1_CAMPAIGN_ID = 'camp-damac-hills-2';
export const MIN_CONNECTED_HUNTER_SIMS = 2;
export const DEFAULT_REQUEUE_BATCH_SIZE = 20;
export const MAX_REQUEUE_BATCH_SIZE = 50;
export const DEFAULT_BASE_BACKOFF_MS = 30_000;
export const DEFAULT_MAX_BACKOFF_MS = 3_600_000;

export interface Dh2TransientRequeueOptions {
  dryRun?: boolean;
  batchSize?: number;
  attempt?: number;
  overrideQuietHours?: boolean;
  minConnectedSims?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
}

export interface Dh2RequeueRecipient {
  phone: string;
  ownerName?: string;
  cluster?: string;
  unitRef?: string;
}

export interface Dh2TransientRequeueResult {
  status: 'REQUEUED' | 'DRY_RUN' | 'BLOCKED_INSUFFICIENT_SIMS' | 'NO_TRANSIENT_FAILURES';
  campaignId: string;
  dryRun: boolean;
  connectedSimsCount: number;
  requiredSimsCount: number;
  transientEligibleCount: number;
  permanentSkippedCount: number;
  batchSize: number;
  queuedCount: number;
  attempt: number;
  backoffMs: number;
  recipients: Dh2RequeueRecipient[];
  dispatchResult?: Record<string, unknown>;
}

export interface Dh2TransientRequeueDeps {
  loadLedger?: () => { entries: Dh2SentEntry[] };
  listPoolAccounts?: () => Array<{ isConnected?: boolean }>;
  dispatchOutreach?: (
    pool: typeof lindaMultiSimPool,
    opts: {
      recipients: Dh2RequeueRecipient[];
      dryRun: boolean;
      overrideQuietHours: boolean;
      campaignId: string;
    }
  ) => Promise<Record<string, unknown>>;
}

function deduplicateTransientRecipients(entries: ReadonlyArray<Dh2SentEntry>): Dh2RequeueRecipient[] {
  const seen = new Set<string>();
  const recipients: Dh2RequeueRecipient[] = [];
  for (const entry of entries) {
    const phone = String(entry.recipientPhone || entry.phoneDigits || '').trim();
    const key = phone.replace(/\D/g, '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    recipients.push({
      phone,
      ownerName: entry.ownerName,
      cluster: entry.cluster,
    });
  }
  return recipients;
}

export async function requeueDh2Part1TransientFailures(
  options: Dh2TransientRequeueOptions = {},
  deps: Dh2TransientRequeueDeps = {}
): Promise<Dh2TransientRequeueResult> {
  const dryRun = Boolean(options.dryRun);
  const minConnectedSims = Math.max(1, Math.floor(options.minConnectedSims ?? MIN_CONNECTED_HUNTER_SIMS));
  const batchSize = Math.max(
    1,
    Math.min(MAX_REQUEUE_BATCH_SIZE, Math.floor(options.batchSize ?? DEFAULT_REQUEUE_BATCH_SIZE))
  );
  const attempt = Math.max(0, Math.floor(options.attempt ?? 0));
  const backoffMs = computeRetryBackoffMs(
    attempt,
    options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS,
    options.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS
  );

  const loadLedger = deps.loadLedger ?? (() => loadSentLedger());
  const listPoolAccounts = deps.listPoolAccounts ?? (() => lindaMultiSimPool.listPoolAccounts());
  const dispatchOutreach =
    deps.dispatchOutreach ??
    ((pool, opts) => executeLindaOutreachHelper(pool, opts) as Promise<Record<string, unknown>>);

  const accounts = listPoolAccounts();
  const connectedSimsCount = accounts.filter((a) => Boolean(a?.isConnected)).length;

  const ledger = loadLedger();
  const { retryable, permanent } = partitionDh2Failures(ledger.entries);
  const dedupedRetryable = deduplicateTransientRecipients(retryable);
  const batch = dedupedRetryable.slice(0, batchSize);

  const baseResult = {
    campaignId: DH2_PART1_CAMPAIGN_ID,
    dryRun,
    connectedSimsCount,
    requiredSimsCount: minConnectedSims,
    transientEligibleCount: dedupedRetryable.length,
    permanentSkippedCount: permanent.length,
    batchSize,
    attempt,
    backoffMs,
  };

  if (batch.length === 0) {
    return {
      ...baseResult,
      status: 'NO_TRANSIENT_FAILURES',
      queuedCount: 0,
      recipients: [],
    };
  }

  if (dryRun) {
    return {
      ...baseResult,
      status: 'DRY_RUN',
      queuedCount: batch.length,
      recipients: batch,
    };
  }

  if (connectedSimsCount < minConnectedSims) {
    return {
      ...baseResult,
      status: 'BLOCKED_INSUFFICIENT_SIMS',
      queuedCount: 0,
      recipients: [],
    };
  }

  const dispatchResult = await dispatchOutreach(lindaMultiSimPool, {
    recipients: batch,
    dryRun: false,
    overrideQuietHours: Boolean(options.overrideQuietHours ?? true),
    campaignId: DH2_PART1_CAMPAIGN_ID,
  });

  return {
    ...baseResult,
    status: 'REQUEUED',
    queuedCount: batch.length,
    recipients: batch,
    dispatchResult,
  };
}
