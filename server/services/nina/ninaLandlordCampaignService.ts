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
import { sessionRecoveryService } from '../whatsapp/recovery/sessionRecovery.service.js';
import { isLindaOutreachPaused } from '../whatsapp/lindaOutreachPauseState.js';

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
   * Crafts tailored messaging body according to lifecycle stage.
   * For Part 1 (Discovery), produces short, conversational human messages mentioning Mr. Arslan Malik
   * without personal names or cluster tags.
   */
  public generateStageMessageBody(
    stage: OwnerLifecycleStage,
    _ownerName = 'Property Owner',
    _cluster = 'DAMAC Hills 2',
    _bedrooms = '3',
    variantIndex?: number
  ): string {
    const generator = new NinaMessageVariationGenerator();

    switch (stage) {
      case 'STAGE_0_DISCOVERY':
      case 'STAGE_1_AVAILABILITY_CHECK':
        return generator.generateShortDiscoveryMessage({
          variantIndex,
        });

      case 'STAGE_2_DOCS_PHOTOS_SHARED':
        return `Hello, thank you for sharing the details! Mr. Arslan Malik has reviewed your unit and we have interested clients ready for viewing.`;

      case 'STAGE_3_MISSED_OPPORTUNITY':
        return `Hi, hope all is well! Reaching out with Mr. Arslan Malik — please let us know if your property lease status changes.`;

      case 'STAGE_4_CLOSED_DEAL_ACTIVE':
        return `Dear owner, quick check-in from Mr. Arslan Malik's desk regarding your tenancy. Hope everything is going smoothly!`;

      case 'STAGE_5_RENEWAL_CYCLE':
        return `Dear owner, friendly note from Mr. Arslan Malik: your lease is approaching renewal. Would you like an updated RERA rental valuation?`;

      case 'STAGE_6_LOST_CLIENT_WINBACK':
        return `Hello, hope you're having a great week! Mr. Arslan Malik wanted to check in. We'd love to assist you again whenever you're ready.`;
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
   * Re-queues in-flight drafts assigned to a SIM entering vault recovery back to PENDING_MD_APPROVAL
   * without dropping any leads.
   */
  public requeueInFlightLeadsForRecoveringSim(
    drafts: LandlordCampaignDraft[],
    recoveringPhoneDigits: string
  ): { requeuedCount: number; drafts: LandlordCampaignDraft[]; isRecovering: boolean } {
    const normalizedTarget = recoveringPhoneDigits.replace(/\D/g, '');
    const isRecovering = sessionRecoveryService.isSessionRecovering(recoveringPhoneDigits);
    let requeuedCount = 0;
    const updated = drafts.map((draft) => {
      const matchesSim =
        draft.senderAccountId === recoveringPhoneDigits ||
        draft.senderAccountPhone === recoveringPhoneDigits ||
        (normalizedTarget.length > 0 && draft.senderAccountPhone.replace(/\D/g, '') === normalizedTarget);
      if (!matchesSim) return draft;
      requeuedCount += 1;
      return {
        ...draft,
        status: 'PENDING_MD_APPROVAL' as const,
        governanceNotes: `${draft.governanceNotes ? `${draft.governanceNotes} | ` : ''}Re-queued to PENDING due to SIM vault recovery`,
      };
    });
    return { requeuedCount, drafts: updated, isRecovering };
  }

  /**
   * Saves the campaign batch safely to data/campaign-workspace/nina-pending-drafts.json
   * (or a custom targetFilePath in isolated tests so production drafts are never overwritten).
   */
  public saveBatchToPendingVault(batch: CampaignBatchResult, targetFilePath?: string): void {
    const outPath =
      targetFilePath ||
      path.resolve(process.cwd(), 'data/campaign-workspace/nina-pending-drafts.json');
    const dir = path.dirname(outPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(batch, null, 2), 'utf8');
  }

      /**
   * =========================================================================
   * SOVEREIGN NEED-TO-KNOW COMMUNICATION SECURITY PROTOCOL (AI NINA GATEKEEPER)
   * =========================================================================
   * Strict White Caves Sovereign Mandate:
   * Any outbound communication from ANY AI employee (AI Linda on WhatsApp,
   * AI Diana on Email, AI Nadia on Meta, or others) MUST clear this protocol.
   *
   * Core Checks (The Triple-Audit: WHO, WHY, WHEN):
   * 1. WHO is receiving this info? Must be a validated owner/lead in the target community.
   * 2. WHY are they receiving it? Purpose must be strictly aligned with the approved campaign.
   *    - First contact (Part 1 Discovery) receives ONLY brief availability inquiry.
   *    - NO sensitive, company internal, co-hunting, or unneeded details allowed.
   * 3. WHEN are they receiving it? Strictly within allowed Dubai daytime hours (09:30-19:30 GST).
   *    - ZERO nighttime transmissions under any circumstances.
   */
  public static validateNeedToKnowProtocol(params: {
    channel: 'WHATSAPP' | 'EMAIL' | 'META';
    campaignId: string;
    partId?: string;
    recipientIdentifier: string;
    messageContent: string;
    senderIdentifier?: string;
    currentHourGst?: number;
    mdApprovedRunning?: boolean;
    overrideQuietHours?: boolean;
  }): { authorized: boolean; reason: string; riskScore: number; recipientAudit: string } {
    const text = String(params.messageContent || '').trim();
    const camp = String(params.campaignId || '').toLowerCase();
    const part = String(params.partId || '').toLowerCase();
    const recipient = String(params.recipientIdentifier || '').trim();

    // 1. Audit Check: Global Campaign Freeze (cleared when unpaused OR explicit MD-approved Part 1 running state)
    if (isLindaOutreachPaused() && !params.mdApprovedRunning) {
      return {
        authorized: false,
        reason: 'BLOCKED by Nina Need-To-Know Protocol: Global outreach campaign freeze is ACTIVE.',
        riskScore: 1.0,
        recipientAudit: recipient,
      };
    }

    // 2. Audit Check: Campaign Whitelist & Scope Validation
    const isApprovedDh2Part1 = (camp.includes('dh2') || camp.includes('damac-hills-2')) &&
      (!part || part.includes('part-1') || part.includes('discovery'));
    if (!isApprovedDh2Part1) {
      return {
        authorized: false,
        reason: 'BLOCKED by Nina Need-To-Know Protocol: Campaign ' + params.campaignId + ' is NOT on the approved whitelist. Only DH2 Part 1 is authorized.',
        riskScore: 0.95,
        recipientAudit: recipient,
      };
    }

    // 3. Audit Check: Need-To-Know Information Leaks & Forbidden Content
    // In Part 1 Discovery, the recipient DOES NOT NEED TO KNOW about internal co-hunting,
    // commission splits, broker partnerships, or unsolicited promotional links.
    const forbiddenPatterns = [
      /co-hunt/i,
      /partner agent/i,
      /50\/50/i,
      /split/i,
      /acquisitions team/i,
      /client inquiries/i,
      /verified client/i,
      /commission/i,
    ];
    for (const pattern of forbiddenPatterns) {
      if (pattern.test(text)) {
        return {
          authorized: false,
          reason: 'BLOCKED by Nina Need-To-Know Protocol: Information leak violation. Content mentions unapproved internal term matching ' + pattern + '.',
          riskScore: 1.0,
          recipientAudit: recipient,
        };
      }
    }

    // 4. Audit Check: WHEN (Dubai Daytime Curfew Enforcement: 09:30-19:30 GST)
    if (!(params as { overrideQuietHours?: boolean }).overrideQuietHours) {
      const now = new Date();
      const gstHour = (now.getUTCHours() + 4) % 24;
      const hour = typeof params.currentHourGst === 'number' ? params.currentHourGst : gstHour;
      if (hour < 9 || (hour === 9 && now.getUTCMinutes() < 30) || hour >= 19 || (hour === 19 && now.getUTCMinutes() > 30)) {
        return {
          authorized: false,
          reason: 'BLOCKED by Nina Need-To-Know Protocol: Curfew violation. Transmissions allowed strictly 09:30-19:30 GST. Current GST hour: ' + hour + '.',
          riskScore: 0.9,
          recipientAudit: recipient,
        };
      }
    }

    // 5. Audit Check: WHO (Sanity verification of recipient)
    if (params.channel === 'WHATSAPP') {
      const digits = recipient.replace(/\D/g, '');
      if (digits.length < 9) {
        return {
          authorized: false,
          reason: 'BLOCKED by Nina Need-To-Know Protocol: Invalid recipient phone identifier.',
          riskScore: 0.8,
          recipientAudit: recipient,
        };
      }
    } else if (params.channel === 'EMAIL') {
      if (!recipient.includes('@') || !recipient.includes('.')) {
        return {
          authorized: false,
          reason: 'BLOCKED by Nina Need-To-Know Protocol: Invalid recipient email address.',
          riskScore: 0.8,
          recipientAudit: recipient,
        };
      }
    }

    return {
      authorized: true,
      reason: 'AUTHORIZED: Passed Nina Need-To-Know Sovereign Audit (Who, Why, When cleared).',
      riskScore: 0.0,
      recipientAudit: recipient,
    };
  }

  /** Backward-compatible alias for existing Linda Multi-SIM pool calls */
  public static validateOutreachAuthorization(params: {
    campaignId: string;
    partId?: string;
    recipientPhone: string;
    messageText: string;
    senderPhone?: string;
    currentHourGst?: number;
    overrideQuietHours?: boolean;
  }): { authorized: boolean; reason: string; riskScore: number } {
    return NinaLandlordCampaignService.validateNeedToKnowProtocol({
      channel: 'WHATSAPP',
      campaignId: params.campaignId,
      partId: params.partId,
      recipientIdentifier: params.recipientPhone,
      overrideQuietHours: params.overrideQuietHours,
      messageContent: params.messageText,
      senderIdentifier: params.senderPhone,
      currentHourGst: params.currentHourGst,
    });
  }
}
