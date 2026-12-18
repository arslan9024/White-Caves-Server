/**
 * CLI Runner: Audit & Remediate Lead Deduplication + Quarantine Backlog
 * Dry-run by default (`--apply` required to mutate). AEG-043-P masked logs only.
 * Usage:
 *   npx tsx scripts/remediate-lead-dedupe-quarantine.ts
 *   npx tsx scripts/remediate-lead-dedupe-quarantine.ts --apply --max-clusters=25 --max-quarantine=50
 */

import { prisma } from '../server/database.js';
import { leadDedupeReviewService } from '../server/services/leads/leadDedupeReview.service.js';
import {
  buildBatchRemediationPlan,
  parseBatchRemediationArgs,
  type MaskedClusterInput,
} from '../server/services/leads/leadDedupeBatchPlan.fp.js';
import type { QuarantineQueueItem } from '../server/services/leads/leadDedupeReview.fp.js';

const PAGE_LIMIT = 200;
const ACTOR_ID = 'batch-remediation-cli';

async function scanBacklog(): Promise<{
  duplicateCollisionTotal: number;
  phoneQuarantinedTotal: number;
  clusters: MaskedClusterInput[];
  quarantineItems: QuarantineQueueItem[];
}> {
  const firstPage = await leadDedupeReviewService.getDedupeQueue({ limit: PAGE_LIMIT, offset: 0 });
  const clustersBySurvivor = new Map<string, MaskedClusterInput>();
  const quarantineById = new Map<string, QuarantineQueueItem>();

  const collect = (page: Awaited<ReturnType<typeof leadDedupeReviewService.getDedupeQueue>>) => {
    for (const c of page.clusters) clustersBySurvivor.set(c.suggestedSurvivorId, c);
    for (const q of page.quarantineItems) quarantineById.set(q.lead.id, q);
  };

  collect(firstPage);
  const maxTotal = Math.max(firstPage.duplicateCollisionTotal, firstPage.phoneQuarantinedTotal);
  for (let offset = PAGE_LIMIT; offset < maxTotal; offset += PAGE_LIMIT) {
    const page = await leadDedupeReviewService.getDedupeQueue({ limit: PAGE_LIMIT, offset });
    collect(page);
  }

  return {
    duplicateCollisionTotal: firstPage.duplicateCollisionTotal,
    phoneQuarantinedTotal: firstPage.phoneQuarantinedTotal,
    clusters: Array.from(clustersBySurvivor.values()),
    quarantineItems: Array.from(quarantineById.values()),
  };
}

async function main(): Promise<void> {
  const options = parseBatchRemediationArgs(process.argv.slice(2));
  console.info(
    `[remediate-lead-dedupe] Starting audit (dryRun=${options.dryRun}, mode=${options.mode})...`,
  );

  const backlog = await scanBacklog();
  const plan = buildBatchRemediationPlan({ ...backlog, options });

  console.info(
    '[remediate-lead-dedupe] Audit Summary:',
    JSON.stringify(
      {
        dryRun: options.dryRun,
        duplicateCollisionTotal: plan.duplicateCollisionTotal,
        phoneQuarantinedTotal: plan.phoneQuarantinedTotal,
        scannedClusters: plan.scannedClusters,
        scannedDuplicateRecords: plan.scannedDuplicateRecords,
        scannedQuarantineItems: plan.scannedQuarantineItems,
        quarantineBreakdown: plan.quarantineBreakdown,
        plannedClusterMergeCount: plan.plannedClusterMerges.length,
        plannedQuarantineActionCount: plan.plannedQuarantineActions.length,
      },
      null,
      2,
    ),
  );

  if (options.dryRun) {
    console.info('[remediate-lead-dedupe] Dry-run complete. Re-run with --apply to execute.');
    return;
  }

  let mergedClusters = 0;
  let resolvedQuarantine = 0;

  for (const merge of plan.plannedClusterMerges) {
    await leadDedupeReviewService.mergeDuplicateCluster({
      survivorId: merge.survivorId,
      duplicateIds: merge.duplicateIds,
      actorId: ACTOR_ID,
    });
    mergedClusters += 1;
  }

  for (const item of plan.plannedQuarantineActions) {
    await leadDedupeReviewService.resolveQuarantinedLead({
      leadId: item.leadId,
      action: item.action,
      actorId: ACTOR_ID,
    });
    resolvedQuarantine += 1;
  }

  console.info(
    `[remediate-lead-dedupe] Applied: mergedClusters=${mergedClusters}, resolvedQuarantine=${resolvedQuarantine}`,
  );
}

main()
  .catch((err) => {
    console.error('[remediate-lead-dedupe] Fatal error:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
