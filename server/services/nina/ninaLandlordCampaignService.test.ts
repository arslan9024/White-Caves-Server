import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  NinaLandlordCampaignService,
} from './ninaLandlordCampaignService.js';
import { NinaConversationAuditor } from './ninaConversationAuditor.js';

describe('NinaLandlordCampaignService — Strict PENDING_MD_APPROVAL Mode', () => {
  const auditor = new NinaConversationAuditor();
  const campaignService = new NinaLandlordCampaignService(auditor);

  it('generates tailored messages across all 7 stages', () => {
    const stages = [
      'STAGE_0_DISCOVERY',
      'STAGE_1_AVAILABILITY_CHECK',
      'STAGE_2_DOCS_PHOTOS_SHARED',
      'STAGE_3_MISSED_OPPORTUNITY',
      'STAGE_4_CLOSED_DEAL_ACTIVE',
      'STAGE_5_RENEWAL_CYCLE',
      'STAGE_6_LOST_CLIENT_WINBACK',
    ] as const;

    for (const stage of stages) {
      const msg = campaignService.generateStageMessageBody(stage, 'Arslan', 'Camelia', '3');
      expect(msg.length).toBeGreaterThan(25);
    }
  });

  it('prepares campaign drafts strictly in PENDING_MD_APPROVAL with 0 dispatched', () => {
    const profiles = auditor.auditDamacHills2Owners([
      { ownerPhone: '+971501112233', ownerName: 'Ahmed Al Maktoum', cluster: 'Camelia' },
      { ownerPhone: '+971504445566', ownerName: 'Layla Al Marri', cluster: 'Albizia', notes: 'Title deed provided' },
      { ownerPhone: '+971507778899', ownerName: 'Fatima Al Marri', cluster: 'Basswood', notes: 'Active lease renewal', daysUntilExpiry: 60 },
    ]);

    const batch = campaignService.prepareCampaignDraftBatch(profiles);

    expect(batch.totalDrafts).toBe(3);
    expect(batch.mode).toBe('PENDING_MD_APPROVAL');
    expect(batch.dispatchedCount).toBe(0);

    for (const draft of batch.drafts) {
      expect(draft.status).toBe('PENDING_MD_APPROVAL');
      expect(draft.requiresMdApproval).toBe(true);
      expect(draft.messageBody).toBeTruthy();
      expect(draft.senderAccountPhone).toMatch(/^\+971/);
    }
  });

  it('saves batch to an isolated vault path without overwriting production drafts or sending', () => {
    const profiles = auditor.auditDamacHills2Owners([
      { ownerPhone: '+971501234567', ownerName: 'Test Owner', cluster: 'Pacifica' },
    ]);
    const batch = campaignService.prepareCampaignDraftBatch(profiles, { batchId: 'test-batch-001' });
    const tmpVault = path.join(os.tmpdir(), `nina-pending-drafts-test-${Date.now()}.json`);

    try {
      expect(() => campaignService.saveBatchToPendingVault(batch, tmpVault)).not.toThrow();
      const saved = JSON.parse(fs.readFileSync(tmpVault, 'utf8'));
      expect(saved.batchId).toBe('test-batch-001');
      expect(saved.dispatchedCount).toBe(0);
    } finally {
      if (fs.existsSync(tmpVault)) fs.unlinkSync(tmpVault);
    }
  });
});
