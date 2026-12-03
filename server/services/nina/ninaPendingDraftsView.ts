/**
 * ninaPendingDraftsView.ts
 * White Caves Real Estate LLC — Read-Only Loader for AI Nina Pending MD Approval Drafts
 *
 * Supplies formatted summary lines for Column B in lindaInteractiveTerminal.ts
 * without bloating the terminal module (AEG-042 < 350 lines).
 */

import fs from 'node:fs';
import path from 'node:path';
import type { CampaignBatchResult } from './ninaLandlordCampaignService.js';

export interface PendingDraftsSummary {
  loaded: boolean;
  batchId: string;
  totalDrafts: number;
  dispatchedCount: number;
  mode: string;
  breakdownByStage: Record<string, number>;
  breakdownBySenderAccount: Record<string, number>;
  sampleDrafts: Array<{
    recipientPhone: string;
    ownerName: string;
    cluster: string;
    senderAccountPhone: string;
    lifecycleStage: string;
    engagementTier: string;
    messagePreview: string;
  }>;
}

export function loadNinaPendingDraftsSummary(
  vaultPath?: string,
  sampleLimit = 12
): PendingDraftsSummary {
  const filePath =
    vaultPath ||
    path.resolve(process.cwd(), 'data/campaign-workspace/nina-pending-drafts.json');

  if (!fs.existsSync(filePath)) {
    return {
      loaded: false,
      batchId: 'NONE',
      totalDrafts: 0,
      dispatchedCount: 0,
      mode: 'PENDING_MD_APPROVAL',
      breakdownByStage: {},
      breakdownBySenderAccount: {},
      sampleDrafts: [],
    };
  }

  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as CampaignBatchResult;
    const drafts = Array.isArray(raw.drafts) ? raw.drafts : [];
    return {
      loaded: true,
      batchId: raw.batchId || 'UNKNOWN',
      totalDrafts: raw.totalDrafts ?? drafts.length,
      dispatchedCount: raw.dispatchedCount ?? 0,
      mode: raw.mode || 'PENDING_MD_APPROVAL',
      breakdownByStage: raw.breakdownByStage || {},
      breakdownBySenderAccount: raw.breakdownBySenderAccount || {},
      sampleDrafts: drafts.slice(0, sampleLimit).map((d: any) => ({
        recipientPhone: d.recipientPhone,
        ownerName: d.ownerName || 'Property Owner',
        cluster: d.cluster || 'DAMAC Hills 2',
        senderAccountPhone: d.senderAccountPhone,
        lifecycleStage: d.lifecycleStage,
        engagementTier: d.engagementTier,
        messagePreview: String(d.messageBody || '').slice(0, 60),
      })),
    };
  } catch {
    return {
      loaded: false,
      batchId: 'PARSE_ERROR',
      totalDrafts: 0,
      dispatchedCount: 0,
      mode: 'PENDING_MD_APPROVAL',
      breakdownByStage: {},
      breakdownBySenderAccount: {},
      sampleDrafts: [],
    };
  }
}
