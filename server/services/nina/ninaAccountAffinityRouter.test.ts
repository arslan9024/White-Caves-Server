import { describe, expect, it } from 'vitest';
import {
  classifyOwnerLifecycleStage,
  determineEngagementTier,
  selectCampaignTrackForStage,
} from './ninaLifecyclePolicies.js';
import { NinaAccountAffinityRouter } from './ninaAccountAffinityRouter.js';

describe('Nina Lifecycle Policies & Account Affinity Router', () => {
  it('correctly classifies all 7 lifecycle stages', () => {
    // Stage 0: Clean Discovery
    expect(
      classifyOwnerLifecycleStage({
        isClosedDealPast: false,
        isActiveLeaseWhiteCaves: false,
        isLeaseExpiringWithin90Days: false,
        rentedByCompetitor: false,
        hasSharedDocsOrPhotos: false,
        hasRepliedAvailability: false,
        hasHistoricThread: false,
      })
    ).toBe('STAGE_0_DISCOVERY');

    // Stage 1: Availability Check
    expect(
      classifyOwnerLifecycleStage({
        isClosedDealPast: false,
        isActiveLeaseWhiteCaves: false,
        isLeaseExpiringWithin90Days: false,
        rentedByCompetitor: false,
        hasSharedDocsOrPhotos: false,
        hasRepliedAvailability: true,
        hasHistoricThread: true,
      })
    ).toBe('STAGE_1_AVAILABILITY_CHECK');

    // Stage 2: Docs & Photos Shared
    expect(
      classifyOwnerLifecycleStage({
        isClosedDealPast: false,
        isActiveLeaseWhiteCaves: false,
        isLeaseExpiringWithin90Days: false,
        rentedByCompetitor: false,
        hasSharedDocsOrPhotos: true,
        hasRepliedAvailability: true,
        hasHistoricThread: true,
      })
    ).toBe('STAGE_2_DOCS_PHOTOS_SHARED');

    // Stage 3: Missed Opportunity (Competitor rented)
    expect(
      classifyOwnerLifecycleStage({
        isClosedDealPast: false,
        isActiveLeaseWhiteCaves: false,
        isLeaseExpiringWithin90Days: false,
        rentedByCompetitor: true,
        hasSharedDocsOrPhotos: false,
        hasRepliedAvailability: true,
        hasHistoricThread: true,
      })
    ).toBe('STAGE_3_MISSED_OPPORTUNITY');

    // Stage 4: Closed Deal Active
    expect(
      classifyOwnerLifecycleStage({
        isClosedDealPast: true,
        isActiveLeaseWhiteCaves: true,
        isLeaseExpiringWithin90Days: false,
        rentedByCompetitor: false,
        hasSharedDocsOrPhotos: true,
        hasRepliedAvailability: true,
        hasHistoricThread: true,
      })
    ).toBe('STAGE_4_CLOSED_DEAL_ACTIVE');

    // Stage 5: Renewal Cycle (90 days)
    expect(
      classifyOwnerLifecycleStage({
        isClosedDealPast: true,
        isActiveLeaseWhiteCaves: true,
        isLeaseExpiringWithin90Days: true,
        rentedByCompetitor: false,
        hasSharedDocsOrPhotos: true,
        hasRepliedAvailability: true,
        hasHistoricThread: true,
      })
    ).toBe('STAGE_5_RENEWAL_CYCLE');

    // Stage 6: Lost Client Winback
    expect(
      classifyOwnerLifecycleStage({
        isClosedDealPast: true,
        isActiveLeaseWhiteCaves: false,
        isLeaseExpiringWithin90Days: false,
        rentedByCompetitor: true,
        hasSharedDocsOrPhotos: true,
        hasRepliedAvailability: true,
        hasHistoricThread: true,
      })
    ).toBe('STAGE_6_LOST_CLIENT_WINBACK');
  });

  it('determines engagement tiers from WhatsApp ACK indicators', () => {
    expect(determineEngagementTier({ inboundCount: 2, outboundCount: 5, lastAck: 3 })).toBe('TIER_1_ACTIVE_REPLIED');
    expect(determineEngagementTier({ inboundCount: 0, outboundCount: 1, lastAck: 3 })).toBe('TIER_2_WARM_BLUE_TICK');
    expect(determineEngagementTier({ inboundCount: 0, outboundCount: 1, lastAck: 2 })).toBe('TIER_3_DELIVERED_GREY');
    expect(determineEngagementTier({ inboundCount: 0, outboundCount: 1, lastAck: 1 })).toBe('TIER_4_SENT_SINGLE_GREY');
    expect(determineEngagementTier({ inboundCount: 0, outboundCount: 0, lastAck: 0 })).toBe('TIER_5_CLEAN_NEW');
  });

  it('routes existing clients strictly to their historic account and new clients to Primary Master', () => {
    // Existing Client with historic conversation on SIM 04 (+971589969886)
    const existingRoute = NinaAccountAffinityRouter.resolveAffinityRoute({
      ownerPhone: '+971501112233',
      normalizedDigits: '971501112233',
      hasHistoricThread: true,
      historicAccountId: 'sim-04-hunter',
      historicPhoneNumber: '+971589969886',
      engagementTier: 'TIER_1_ACTIVE_REPLIED',
      lifecycleStage: 'STAGE_6_LOST_CLIENT_WINBACK',
      inboundRepliesCount: 4,
      outboundSendsCount: 6,
      lastAckCode: 3,
      hasSharedDocs: true,
      hasSharedPhotos: true,
      recommendedCampaignTrack: 'TRACK_WINBACK_PREVIOUS_HAPPY_CLIENT',
      requiresManualApproval: true,
    });

    expect(existingRoute.targetAccountId).toBe('sim-04-hunter');
    expect(existingRoute.targetPhoneNumber).toBe('+971589969886');
    expect(existingRoute.isExistingClient).toBe(true);
    expect(existingRoute.campaignTrack).toBe('TRACK_WINBACK_PREVIOUS_HAPPY_CLIENT');

    // Brand New Prospect
    const newRoute = NinaAccountAffinityRouter.resolveAffinityRoute({
      ownerPhone: '+971509998877',
      normalizedDigits: '971509998877',
      hasHistoricThread: false,
      engagementTier: 'TIER_5_CLEAN_NEW',
      lifecycleStage: 'STAGE_0_DISCOVERY',
      inboundRepliesCount: 0,
      outboundSendsCount: 0,
      lastAckCode: 0,
      hasSharedDocs: false,
      hasSharedPhotos: false,
      recommendedCampaignTrack: 'TRACK_NEW_OWNER_DH2_MARKET_UPDATE',
      requiresManualApproval: true,
    });

    expect(newRoute.targetAccountId).toBe('sim-01-master');
    expect(newRoute.targetPhoneNumber).toBe('+971505760056');
    expect(newRoute.isExistingClient).toBe(false);
    expect(newRoute.campaignTrack).toBe('TRACK_NEW_OWNER_DH2_MARKET_UPDATE');
  });

  it('generates drafts requiring explicit MD approval before dispatching', () => {
    const route = NinaAccountAffinityRouter.resolveAffinityRoute({
      ownerPhone: '+971501112233',
      normalizedDigits: '971501112233',
      hasHistoricThread: true,
      historicAccountId: 'sim-04-hunter',
      historicPhoneNumber: '+971589969886',
      engagementTier: 'TIER_1_ACTIVE_REPLIED',
      lifecycleStage: 'STAGE_2_DOCS_PHOTOS_SHARED',
      inboundRepliesCount: 2,
      outboundSendsCount: 3,
      lastAckCode: 3,
      hasSharedDocs: true,
      hasSharedPhotos: true,
      recommendedCampaignTrack: 'TRACK_VERIFIED_LISTING_READY_TENANT_PITCH',
      requiresManualApproval: true,
    });

    const draft = NinaAccountAffinityRouter.createPendingApprovalDraft(
      {
        ownerPhone: '+971501112233',
        normalizedDigits: '971501112233',
        hasHistoricThread: true,
        engagementTier: 'TIER_1_ACTIVE_REPLIED',
        lifecycleStage: 'STAGE_2_DOCS_PHOTOS_SHARED',
        inboundRepliesCount: 2,
        outboundSendsCount: 3,
        lastAckCode: 3,
        hasSharedDocs: true,
        hasSharedPhotos: true,
        recommendedCampaignTrack: 'TRACK_VERIFIED_LISTING_READY_TENANT_PITCH',
        requiresManualApproval: true,
      },
      route,
      'Good afternoon! We have verified tenant viewings for Camelia 3BR this week...'
    );

    expect(draft.requiresMdApproval).toBe(true);
    expect(draft.status).toBe('PENDING_MD_APPROVAL');
    expect(draft.senderAccountPhone).toBe('+971589969886');
  });
});
