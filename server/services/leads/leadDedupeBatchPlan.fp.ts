/**
 * leadDedupeBatchPlan.fp.ts — Pure FP batch audit & remediation planner for
 * Lead Deduplication and Quarantine backlog reduction.
 * AEG-042 (< 350 lines) | AEG-046 (Pure FP, zero I/O) | AEG-043-P (masked only)
 */

import type {
  DedupeCollisionCluster,
  QuarantineClassification,
  QuarantineQueueItem,
} from './leadDedupeReview.fp.js';

export type RemediationMode = 'all' | 'dedupe' | 'quarantine';

export interface BatchRemediationOptions {
  readonly dryRun: boolean;
  readonly mode: RemediationMode;
  readonly maxClusters: number;
  readonly maxQuarantine: number;
  readonly includeIntlRecovery: boolean;
  readonly archiveInvalid: boolean;
}

export interface PlannedClusterMerge {
  readonly survivorId: string;
  readonly duplicateIds: readonly string[];
  readonly canonicalPhoneMasked: string;
}

export interface PlannedQuarantineAction {
  readonly leadId: string;
  readonly action: 'RECOVER' | 'ARCHIVE';
  readonly classification: QuarantineClassification;
  readonly maskedPhone: string;
}

export interface BacklogAuditSummary {
  readonly duplicateCollisionTotal: number;
  readonly phoneQuarantinedTotal: number;
  readonly scannedClusters: number;
  readonly scannedDuplicateRecords: number;
  readonly scannedQuarantineItems: number;
  readonly quarantineBreakdown: Record<QuarantineClassification, number>;
  readonly plannedClusterMerges: readonly PlannedClusterMerge[];
  readonly plannedQuarantineActions: readonly PlannedQuarantineAction[];
}

export type MaskedClusterInput = Omit<DedupeCollisionCluster, 'canonicalPhoneE164'>;

export function createEmptyQuarantineBreakdown(): Record<QuarantineClassification, number> {
  return {
    RECOVERABLE_UAE: 0,
    RECOVERABLE_INTL: 0,
    LANDLINE: 0,
    SHORT_CODE: 0,
    INVALID: 0,
  };
}

function parsePositiveInt(argv: readonly string[], prefix: string, fallback: number): number {
  const arg = argv.find((a) => a.startsWith(prefix));
  if (!arg) return fallback;
  const parsed = Number(arg.slice(prefix.length));
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

export function parseBatchRemediationArgs(argv: readonly string[]): BatchRemediationOptions {
  const modeArg = argv.find((a) => a.startsWith('--mode='))?.slice('--mode='.length);
  const mode: RemediationMode =
    modeArg === 'dedupe' || modeArg === 'quarantine' || modeArg === 'all' ? modeArg : 'all';

  return {
    dryRun: !argv.includes('--apply'),
    mode,
    maxClusters: parsePositiveInt(argv, '--max-clusters=', 25),
    maxQuarantine: parsePositiveInt(argv, '--max-quarantine=', 50),
    includeIntlRecovery: !argv.includes('--uae-only'),
    archiveInvalid: argv.includes('--archive-invalid'),
  };
}

export function buildBatchRemediationPlan(input: {
  duplicateCollisionTotal: number;
  phoneQuarantinedTotal: number;
  clusters: readonly MaskedClusterInput[];
  quarantineItems: readonly QuarantineQueueItem[];
  options: BatchRemediationOptions;
}): BacklogAuditSummary {
  const breakdown = createEmptyQuarantineBreakdown();
  const plannedClusterMerges: PlannedClusterMerge[] = [];
  const plannedQuarantineActions: PlannedQuarantineAction[] = [];

  let scannedDuplicateRecords = 0;
  for (const cluster of input.clusters) {
    scannedDuplicateRecords += cluster.duplicateIds.length;
    if (
      (input.options.mode === 'all' || input.options.mode === 'dedupe') &&
      plannedClusterMerges.length < input.options.maxClusters &&
      cluster.duplicateIds.length > 0
    ) {
      plannedClusterMerges.push({
        survivorId: cluster.suggestedSurvivorId,
        duplicateIds: [...cluster.duplicateIds],
        canonicalPhoneMasked: cluster.canonicalPhoneMasked,
      });
    }
  }

  for (const item of input.quarantineItems) {
    breakdown[item.classification] += 1;
    if (
      (input.options.mode !== 'all' && input.options.mode !== 'quarantine') ||
      plannedQuarantineActions.length >= input.options.maxQuarantine
    ) {
      continue;
    }

    if (
      item.classification === 'RECOVERABLE_UAE' ||
      (item.classification === 'RECOVERABLE_INTL' && input.options.includeIntlRecovery)
    ) {
      plannedQuarantineActions.push({
        leadId: item.lead.id,
        action: 'RECOVER',
        classification: item.classification,
        maskedPhone: item.suggestedE164Masked ?? item.lead.maskedPhone,
      });
    } else if (
      input.options.archiveInvalid &&
      (item.classification === 'INVALID' || item.classification === 'SHORT_CODE')
    ) {
      plannedQuarantineActions.push({
        leadId: item.lead.id,
        action: 'ARCHIVE',
        classification: item.classification,
        maskedPhone: item.lead.maskedPhone,
      });
    }
  }

  return {
    duplicateCollisionTotal: input.duplicateCollisionTotal,
    phoneQuarantinedTotal: input.phoneQuarantinedTotal,
    scannedClusters: input.clusters.length,
    scannedDuplicateRecords,
    scannedQuarantineItems: input.quarantineItems.length,
    quarantineBreakdown: breakdown,
    plannedClusterMerges,
    plannedQuarantineActions,
  };
}
