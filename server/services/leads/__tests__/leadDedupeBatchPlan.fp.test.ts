/**
 * leadDedupeBatchPlan.fp.test.ts — Unit tests for pure FP batch remediation planning.
 */

import { describe, expect, it } from 'vitest';
import {
  buildBatchRemediationPlan,
  parseBatchRemediationArgs,
  type MaskedClusterInput,
} from '../leadDedupeBatchPlan.fp.js';
import type { QuarantineQueueItem } from '../leadDedupeReview.fp.js';

function makeQuarantineItem(
  id: string,
  classification: QuarantineQueueItem['classification'],
  maskedPhone = '971***111',
): QuarantineQueueItem {
  return {
    lead: {
      id,
      name: `Lead ${id}`,
      maskedPhone,
      status: 'ICE_COLD',
      source: 'AKOYA_PMS',
      score: 20,
      roles: [],
      tags: ['phone_quarantined'],
      isPastClient: false,
      dealHistoryCount: 0,
      createdAtIso: '2026-12-15T00:00:00.000Z',
    },
    classification,
    suggestedE164Masked: classification.startsWith('RECOVERABLE') ? maskedPhone : null,
    salvageReason: classification.startsWith('RECOVERABLE') ? 'normalized_e164' : null,
  };
}

describe('leadDedupeBatchPlan.fp', () => {
  it('defaults to dry-run with archiveInvalid disabled', () => {
    const opts = parseBatchRemediationArgs([]);
    expect(opts.dryRun).toBe(true);
    expect(opts.mode).toBe('all');
    expect(opts.archiveInvalid).toBe(false);
    expect(opts.includeIntlRecovery).toBe(true);
  });

  it('respects caps and only archives invalid leads when --archive-invalid is passed', () => {
    const clusters: MaskedClusterInput[] = [
      {
        canonicalPhoneMasked: '971***567',
        suggestedSurvivorId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
        duplicateIds: ['bbbbbbbbbbbbbbbbbbbbbbbb', 'cccccccccccccccccccccccc'],
        members: [],
      },
      {
        canonicalPhoneMasked: '971***890',
        suggestedSurvivorId: 'dddddddddddddddddddddddd',
        duplicateIds: ['eeeeeeeeeeeeeeeeeeeeeeee'],
        members: [],
      },
    ];
    const quarantineItems: QuarantineQueueItem[] = [
      makeQuarantineItem('111111111111111111111111', 'RECOVERABLE_UAE'),
      makeQuarantineItem('222222222222222222222222', 'RECOVERABLE_INTL'),
      makeQuarantineItem('333333333333333333333333', 'INVALID'),
      makeQuarantineItem('444444444444444444444444', 'LANDLINE'),
    ];

    const safePlan = buildBatchRemediationPlan({
      duplicateCollisionTotal: 2383,
      phoneQuarantinedTotal: 1188,
      clusters,
      quarantineItems,
      options: parseBatchRemediationArgs(['--max-clusters=1', '--max-quarantine=10']),
    });

    expect(safePlan.plannedClusterMerges).toHaveLength(1);
    expect(safePlan.quarantineBreakdown).toEqual({
      RECOVERABLE_UAE: 1,
      RECOVERABLE_INTL: 1,
      LANDLINE: 1,
      SHORT_CODE: 0,
      INVALID: 1,
    });
    expect(safePlan.plannedQuarantineActions.map((a) => a.action)).toEqual(['RECOVER', 'RECOVER']);

    const archivePlan = buildBatchRemediationPlan({
      duplicateCollisionTotal: 2383,
      phoneQuarantinedTotal: 1188,
      clusters,
      quarantineItems,
      options: parseBatchRemediationArgs(['--archive-invalid', '--uae-only']),
    });

    expect(archivePlan.plannedQuarantineActions).toEqual([
      {
        leadId: '111111111111111111111111',
        action: 'RECOVER',
        classification: 'RECOVERABLE_UAE',
        maskedPhone: '971***111',
      },
      {
        leadId: '333333333333333333333333',
        action: 'ARCHIVE',
        classification: 'INVALID',
        maskedPhone: '971***111',
      },
    ]);
  });
});
