/**
 * ninaLifecyclePolicies.ts
 * White Caves Real Estate LLC — AI Nina Conversation Lifecycle & Affinity Policy Engine
 *
 * Core Directives:
 * 1. Account Affinity: Historic conversations remain strictly locked to their original WhatsApp line.
 *    New/clean property owners route exclusively to Primary Master (+971505760056).
 * 2. Stage Classification:
 *    - STAGE_0_DISCOVERY: Cold/New owner, never contacted.
 *    - STAGE_1_AVAILABILITY_CHECK: Inquired on unit status, waiting for response or unreplied.
 *    - STAGE_2_DOCS_PHOTOS_SHARED: Owner provided title deed, passport, photos, Ejari (high value listing).
 *    - STAGE_3_MISSED_OPPORTUNITY: Inventory was listed, but rented by competitor/another agency or expired.
 *    - STAGE_4_CLOSED_DEAL_ACTIVE: White Caves successfully rented the property (active tenant in residence).
 *    - STAGE_5_RENEWAL_CYCLE: White Caves tenancy approaching 90-day statutory notice for renewal/re-listing.
 *    - STAGE_6_LOST_CLIENT_WINBACK: Property previously rented by White Caves in past years, later rented by third party, now ripe for win-back.
 * 3. Human Gatekeeper: Zero automated sends without explicit MD approval.
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

export type OwnerLifecycleStage =
  | 'STAGE_0_DISCOVERY'
  | 'STAGE_1_AVAILABILITY_CHECK'
  | 'STAGE_2_DOCS_PHOTOS_SHARED'
  | 'STAGE_3_MISSED_OPPORTUNITY'
  | 'STAGE_4_CLOSED_DEAL_ACTIVE'
  | 'STAGE_5_RENEWAL_CYCLE'
  | 'STAGE_6_LOST_CLIENT_WINBACK';

export type MessageEngagementTier =
  | 'TIER_1_ACTIVE_REPLIED'    // Owner replied + positive sentiment
  | 'TIER_2_WARM_BLUE_TICK'    // Double blue tick (ACK=3), read but unreplied
  | 'TIER_3_DELIVERED_GREY'    // Double grey tick (ACK=2), delivered
  | 'TIER_4_SENT_SINGLE_GREY'  // Single tick (ACK=1), sent but undelivered
  | 'TIER_5_CLEAN_NEW';        // Never contacted

export interface NinaOwnerChatProfile {
  ownerPhone: string;
  normalizedDigits: string;
  ownerName?: string;
  cluster?: string;
  unitNumber?: string;
  bedrooms?: string;
  historicAccountId?: string;
  historicPhoneNumber?: string;
  hasHistoricThread: boolean;
  engagementTier: MessageEngagementTier;
  lifecycleStage: OwnerLifecycleStage;
  lastInteractionDate?: string;
  lastMessageText?: string;
  inboundRepliesCount: number;
  outboundSendsCount: number;
  lastAckCode: number; // 1=Sent, 2=Delivered, 3=Read, 4=Played
  hasSharedDocs: boolean;
  hasSharedPhotos: boolean;
  previousLeaseEndDate?: string;
  recommendedCampaignTrack: string;
  requiresManualApproval: true;
}

export interface AffinityRoutingDecision {
  ownerPhone: string;
  targetAccountId: string;
  targetPhoneNumber: string;
  isExistingClient: boolean;
  lifecycleStage: OwnerLifecycleStage;
  engagementTier: MessageEngagementTier;
  campaignTrack: string;
  rationale: string;
  safetyCheckPassed: boolean;
}

/**
 * Classifies the exact lifecycle stage based on engagement and deal history.
 */
export function classifyOwnerLifecycleStage(input: {
  isClosedDealPast: boolean;
  isActiveLeaseWhiteCaves: boolean;
  isLeaseExpiringWithin90Days: boolean;
  rentedByCompetitor: boolean;
  hasSharedDocsOrPhotos: boolean;
  hasRepliedAvailability: boolean;
  hasHistoricThread: boolean;
}): OwnerLifecycleStage {
  if (input.isActiveLeaseWhiteCaves && input.isLeaseExpiringWithin90Days) {
    return 'STAGE_5_RENEWAL_CYCLE';
  }
  if (input.isActiveLeaseWhiteCaves) {
    return 'STAGE_4_CLOSED_DEAL_ACTIVE';
  }
  if (input.isClosedDealPast && input.rentedByCompetitor) {
    return 'STAGE_6_LOST_CLIENT_WINBACK';
  }
  if (input.hasSharedDocsOrPhotos) {
    return 'STAGE_2_DOCS_PHOTOS_SHARED';
  }
  if (input.rentedByCompetitor) {
    return 'STAGE_3_MISSED_OPPORTUNITY';
  }
  if (input.hasHistoricThread || input.hasRepliedAvailability) {
    return 'STAGE_1_AVAILABILITY_CHECK';
  }
  return 'STAGE_0_DISCOVERY';
}

/**
 * Determines message engagement tier from WhatsApp ACK status and reply ratio.
 */
export function determineEngagementTier(input: {
  inboundCount: number;
  outboundCount: number;
  lastAck: number;
}): MessageEngagementTier {
  if (input.inboundCount > 0) return 'TIER_1_ACTIVE_REPLIED';
  if (input.lastAck >= 3) return 'TIER_2_WARM_BLUE_TICK';
  if (input.lastAck === 2) return 'TIER_3_DELIVERED_GREY';
  if (input.outboundCount > 0) return 'TIER_4_SENT_SINGLE_GREY';
  return 'TIER_5_CLEAN_NEW';
}

/**
 * Selects the tailored campaign narrative tailored to the owner's stage.
 */
export function selectCampaignTrackForStage(stage: OwnerLifecycleStage): string {
  switch (stage) {
    case 'STAGE_0_DISCOVERY':
      return 'TRACK_NEW_OWNER_DH2_MARKET_UPDATE';
    case 'STAGE_1_AVAILABILITY_CHECK':
      return 'TRACK_AVAILABILITY_FOLLOWUP_DIRECT';
    case 'STAGE_2_DOCS_PHOTOS_SHARED':
      return 'TRACK_VERIFIED_LISTING_READY_TENANT_PITCH';
    case 'STAGE_3_MISSED_OPPORTUNITY':
      return 'TRACK_MISSED_OPPORTUNITY_RELINK';
    case 'STAGE_4_CLOSED_DEAL_ACTIVE':
      return 'TRACK_ACTIVE_TENANCY_HEALTH_CHECK';
    case 'STAGE_5_RENEWAL_CYCLE':
      return 'TRACK_STATUTORY_90_DAY_RENEWAL_OPPORTUNITY';
    case 'STAGE_6_LOST_CLIENT_WINBACK':
      return 'TRACK_WINBACK_PREVIOUS_HAPPY_CLIENT';
  }
}
