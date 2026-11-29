/**
 * ninaLandlordCampaignService.ts
 * White Caves Real Estate LLC — AI Nina Landlord Campaign Service (Pending MD Approval)
 *
 * Strict AEGIS V5.1 Invariant:
 * ZERO automated sends. All campaign messages are generated strictly in PENDING_MD_APPROVAL
 * status with dedicated human approval gating before any network dispatch can occur.
 *
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  type NinaOwnerChatProfile,
  type OwnerLifecycleStage,
} from './ninaLifecyclePolicies.js';
import { NinaAccountAffinityRouter } from './ninaAccountAffinityRouter.js';
import { NinaConversationAuditor } from './ninaConversationAuditor.js';

import { NinaMessageVariationGenerator } from './ninaMessageVariationGenerator.js';

export interface LandlordCampaignDraft {
  draftId: string;
  recipientPhone: string;
  ownerName: string;
  cluster: string;
  senderAccountPhone: string;
  senderAccountId: string;
  lifecycleStage: OwnerLifecycleStage;
  engagementTier: string;
  campaignTrack: string;
  messageBody: string;
  requiresMdApproval: true;
  status: 'PENDING_MD_APPROVAL';
  createdAt: string;
  governanceNotes: string;
}

export interface CampaignBatchResult {
  batchId: string;
  totalDrafts: number;
  mode: 'PENDING_MD_APPROVAL';
  breakdownByStage: Record<string, number>;
  breakdownBySenderAccount: Record<string, number>;
  drafts: LandlordCampaignDraft[];
  dispatchedCount: 0; // Strictly 0
}

export class NinaLandlordCampaignService {
  private readonly auditor: NinaConversationAuditor;

  constructor(auditor = new NinaConversationAuditor()) {
    this.auditor = auditor;
  }

  /**
   * Crafts tailored messaging body according to lifecycle stage and DH2 cluster context.
   * For Part 1 (Discovery), produces short, conversational human messages mentioning Mr. Arslan Malik.
   */
  public generateStageMessageBody(
    stage: OwnerLifecycleStage,
    ownerName = 'Property Owner',
    cluster = 'DAMAC Hills 2',
    bedrooms = '3',
    variantIndex?: number
  ): string {
    const generator = new NinaMessageVariationGenerator();

    switch (stage) {
      case 'STAGE_0_DISCOVERY':
      case 'STAGE_1_AVAILABILITY_CHECK':
        return generator.generateShortDiscoveryMessage({
          ownerName,
          cluster,
          variantIndex,
        });

      case 'STAGE_2_DOCS_PHOTOS_SHARED':
        return `Hello ${ownerName}, thank you for sharing the details! Mr. Arslan Malik has reviewed your unit in ${cluster} and we have interested clients ready for viewing.`;

      case 'STAGE_3_MISSED_OPPORTUNITY':
        return `Hi ${ownerName}, hope all is well! Reaching out with Mr. Arslan Malik regarding your ${cluster} property — please let us know if your lease status changes.`;

      case 'STAGE_4_CLOSED_DEAL_ACTIVE':
        return `Dear ${ownerName}, quick check-in from Mr. Arslan Malik's desk regarding your tenancy in ${cluster}. Hope everything is going smoothly!`;

      case 'STAGE_5_RENEWAL_CYCLE':
        return `Dear ${ownerName}, friendly note from Mr. Arslan Malik: your lease in ${cluster} is approaching renewal. Would you like an updated RERA rental valuation?`;

      case 'STAGE_6_LOST_CLIENT_WINBACK':
        return `Hello ${ownerName}, hope you're having a great week! Mr. Arslan Malik wanted to check in regarding your property in ${cluster}. We'd love to assist you again whenever you're ready.`;
    }
  }

  /**
   * Prepares a batch of campaign drafts strictly in PENDING_MD_APPROVAL mode.
   */
  public prepareCampaignDraftBatch(
    profiles: NinaOwnerChatProfile[],
    options?: { batchId?: string }
  ): CampaignBatchResult {
    const batchId = options?.batchId || `batch-nina-${Date.now().toString(36)}`;
    const drafts: LandlordCampaignDraft[] = [];
    const breakdownByStage: Record<string, number> = {};
    const breakdownBySenderAccount: Record<string, number> = {};

    for (const profile of profiles) {
      const route = NinaAccountAffinityRouter.resolveAffinityRoute(profile);
      const messageBody = this.generateStageMessageBody(
        route.lifecycleStage,
        profile.ownerName,
        profile.cluster,
        profile.bedrooms
      );

      const rawDraft = NinaAccountAffinityRouter.createPendingApprovalDraft(
        profile,
        route,
        messageBody
      );

      const draft: LandlordCampaignDraft = {
        draftId: rawDraft.draftId,
        recipientPhone: rawDraft.recipientPhone,
        ownerName: profile.ownerName || 'Property Owner',
        cluster: profile.cluster || 'DAMAC Hills 2',
        senderAccountPhone: rawDraft.senderAccountPhone,
        senderAccountId: rawDraft.senderAccountId,
        lifecycleStage: rawDraft.lifecycleStage,
        engagementTier: rawDraft.engagementTier,
        campaignTrack: rawDraft.campaignTrack,
        messageBody: rawDraft.messageBody,
        requiresMdApproval: true,
        status: 'PENDING_MD_APPROVAL',
        createdAt: rawDraft.createdAt,
        governanceNotes: rawDraft.governanceNotes,
      };

      drafts.push(draft);

      breakdownByStage[draft.lifecycleStage] = (breakdownByStage[draft.lifecycleStage] || 0) + 1;
      breakdownBySenderAccount[draft.senderAccountPhone] =
        (breakdownBySenderAccount[draft.senderAccountPhone] || 0) + 1;
    }

    return {
      batchId,
      totalDrafts: drafts.length,
      mode: 'PENDING_MD_APPROVAL',
      breakdownByStage,
      breakdownBySenderAccount,
      drafts,
      dispatchedCount: 0,
    };
  }

  /**
   * Saves the campaign batch safely to data/campaign-workspace/nina-pending-drafts.json
   */
  public saveBatchToPendingVault(batch: CampaignBatchResult): void {
    const outPath = path.resolve(
      process.cwd(),
      'data/campaign-workspace/nina-pending-drafts.json'
    );
    const dir = path.dirname(outPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(batch, null, 2), 'utf8');
  }
}
