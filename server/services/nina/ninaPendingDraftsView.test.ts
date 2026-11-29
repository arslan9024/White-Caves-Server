import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { loadNinaPendingDraftsSummary } from './ninaPendingDraftsView.js';

describe('loadNinaPendingDraftsSummary', () => {
  it('returns unloaded summary when vault file does not exist', () => {
    const summary = loadNinaPendingDraftsSummary(path.join(os.tmpdir(), 'does-not-exist-nina.json'));
    expect(summary.loaded).toBe(false);
    expect(summary.totalDrafts).toBe(0);
    expect(summary.dispatchedCount).toBe(0);
  });

  it('loads batch metrics and respects sampleLimit', () => {
    const tmp = path.join(os.tmpdir(), `nina-view-test-${Date.now()}.json`);
    fs.writeFileSync(
      tmp,
      JSON.stringify({
        batchId: 'batch-test-view',
        totalDrafts: 2,
        dispatchedCount: 0,
        mode: 'PENDING_MD_APPROVAL',
        breakdownByStage: { STAGE_0_DISCOVERY: 1, STAGE_5_RENEWAL_CYCLE: 1 },
        breakdownBySenderAccount: { '+971505760056': 1, '+971589969886': 1 },
        drafts: [
          {
            recipientPhone: '+971501111111',
            ownerName: 'Owner A',
            cluster: 'Vardon',
            senderAccountPhone: '+971505760056',
            lifecycleStage: 'STAGE_0_DISCOVERY',
            engagementTier: 'TIER_5_CLEAN_NEW',
            messageBody: 'Hello, checking availability of your unit.',
          },
          {
            recipientPhone: '+971502222222',
            ownerName: 'Owner B',
            cluster: 'Camelia',
            senderAccountPhone: '+971589969886',
            lifecycleStage: 'STAGE_5_RENEWAL_CYCLE',
            engagementTier: 'TIER_1_HOT_ENGAGED',
            messageBody: 'Friendly renewal reminder from Mr. Arslan Malik.',
          },
        ],
      }),
      'utf8'
    );

    try {
      const summary = loadNinaPendingDraftsSummary(tmp, 1);
      expect(summary.loaded).toBe(true);
      expect(summary.batchId).toBe('batch-test-view');
      expect(summary.totalDrafts).toBe(2);
      expect(summary.dispatchedCount).toBe(0);
      expect(summary.sampleDrafts).toHaveLength(1);
      expect(summary.sampleDrafts[0].recipientPhone).toBe('+971501111111');
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    }
  });
});
