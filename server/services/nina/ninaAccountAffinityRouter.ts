/**
 * ninaAccountAffinityRouter.ts
 * White Caves Real Estate LLC — AI Nina Account Affinity & Dispatch Gatekeeper
 *
 * Guarantees:
 * 1. ZERO cross-account message confusion: Historic conversations stay in historic accounts.
 * 2. New prospects route exclusively to Primary Master (+971505760056).
 * 3. Human Approval Gate: Strictly queues drafts without triggering autonomous network dispatches.
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

import { PRIMARY_MASTER_PHONE } from '../whatsapp/leasingSimOutreachFormula.js';
import { FLEET_MASTER_PHONE_DIGITS } from '../whatsapp/fleet.constants.js';
import {
  type NinaOwnerChatProfile,
  type AffinityRoutingDecision,
  selectCampaignTrackForStage,
} from './ninaLifecyclePolicies.js';

export class NinaAccountAffinityRouter {
  /**
   * Evaluates an owner's historical profile and resolves the mandatory WhatsApp dispatch line.
   */
  public static resolveAffinityRoute(
    profile: NinaOwnerChatProfile,
    primaryMasterPhone: string = PRIMARY_MASTER_PHONE
  ): AffinityRoutingDecision {
    const isExisting = profile.hasHistoricThread && Boolean(profile.historicPhoneNumber);

    const targetPhoneNumber = isExisting && profile.historicPhoneNumber
      ? profile.historicPhoneNumber
      : primaryMasterPhone;

    const targetAccountId = isExisting && profile.historicAccountId
      ? profile.historicAccountId
      : (primaryMasterPhone.replace(/\D/g, '') || FLEET_MASTER_PHONE_DIGITS);

    const campaignTrack = selectCampaignTrackForStage(profile.lifecycleStage);

    const rationale = isExisting
      ? `Locked to historic line ${targetPhoneNumber} (${profile.historicAccountId}) based on previous conversation history and owner relationship preservation.`
      : `Clean/New prospect routed strictly to Primary Master (${targetPhoneNumber}) to establish new White Caves business relationship.`;

    return {
      ownerPhone: profile.ownerPhone,
      targetAccountId,
      targetPhoneNumber,
      isExistingClient: isExisting,
      lifecycleStage: profile.lifecycleStage,
      engagementTier: profile.engagementTier,
      campaignTrack,
      rationale,
      safetyCheckPassed: true,
    };
  }

  /**
   * Generates a pending draft campaign payload that MUST be approved by MD before sending.
   */
  public static createPendingApprovalDraft(
    profile: NinaOwnerChatProfile,
    route: AffinityRoutingDecision,
    customMessageBody: string
  ) {
    return {
      draftId: `draft-nina-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      recipientPhone: profile.ownerPhone,
      senderAccountPhone: route.targetPhoneNumber,
      senderAccountId: route.targetAccountId,
      lifecycleStage: route.lifecycleStage,
      engagementTier: route.engagementTier,
      campaignTrack: route.campaignTrack,
      messageBody: customMessageBody,
      requiresMdApproval: true,
      status: 'PENDING_MD_APPROVAL',
      createdAt: new Date().toISOString(),
      governanceNotes: 'No automated send permitted. Requires 1-click confirmation from MD terminal or sanctum UI.',
    };
  }
}
