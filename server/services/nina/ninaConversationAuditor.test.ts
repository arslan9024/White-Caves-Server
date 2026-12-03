import { describe, it, expect } from 'vitest';
import {
  NinaConversationAuditor,
  LIVE_WHATSAPP_AUDIT_LINES,
} from './ninaConversationAuditor.js';

describe('NinaConversationAuditor — Read-Only Fleet Audit', () => {
  const auditor = new NinaConversationAuditor();

  it('correctly maps all 6 live connected WhatsApp lines with historic priority before Primary Master', () => {
    expect(LIVE_WHATSAPP_AUDIT_LINES).toHaveLength(6);
    const phones = LIVE_WHATSAPP_AUDIT_LINES.map((l: any) => l.phoneNumber);
    expect(phones).toContain('+971505760056'); // Primary Master
    expect(phones).toContain('+971505110636'); // Master Closer / Hunter 03
    expect(phones).toContain('+971589969886'); // Hunter SIM 04
    expect(phones).toContain('+971553633595'); // Employee 05
    expect(phones).toContain('+971559156636'); // Employee 06
    expect(phones).toContain('+971563616136'); // Master Closer 11
    expect(LIVE_WHATSAPP_AUDIT_LINES[LIVE_WHATSAPP_AUDIT_LINES.length - 1].phoneNumber).toBe('+971505760056');
  });

  it('audits a clean prospect into STAGE_0_DISCOVERY and TIER_5_CLEAN_NEW', () => {
    const profile = auditor.auditPhoneNumber('+971509991234', {
      ownerName: 'Rashid Al Nuaimi',
      cluster: 'Camelia',
    });

    expect(profile.lifecycleStage).toBe('STAGE_0_DISCOVERY');
    expect(profile.engagementTier).toBe('TIER_5_CLEAN_NEW');
    expect(profile.hasHistoricThread).toBe(false);
    expect(profile.requiresManualApproval).toBe(true);
  });

  it('correctly classifies STAGE_5_RENEWAL_CYCLE when lease expires within 90 days', () => {
    const profile = auditor.auditPhoneNumber('+971509995555', {
      ownerName: 'Hamdan Al Maktoum',
      cluster: 'Albizia',
      notes: 'Active lease renewal window',
      daysUntilExpiry: 45,
    });

    expect(profile.lifecycleStage).toBe('STAGE_5_RENEWAL_CYCLE');
    expect(profile.recommendedCampaignTrack).toBe('TRACK_STATUTORY_90_DAY_RENEWAL_OPPORTUNITY');
  });

  it('correctly classifies STAGE_4_CLOSED_DEAL_ACTIVE for active White Caves lease', () => {
    const profile = auditor.auditPhoneNumber('+971509996666', {
      ownerName: 'Saeed Al Tayer',
      cluster: 'Basswood',
      notes: 'Active lease with tenant',
      daysUntilExpiry: 180,
    });

    expect(profile.lifecycleStage).toBe('STAGE_4_CLOSED_DEAL_ACTIVE');
    expect(profile.recommendedCampaignTrack).toBe('TRACK_ACTIVE_TENANCY_HEALTH_CHECK');
  });

  it('correctly classifies STAGE_2_DOCS_PHOTOS_SHARED when title deed is on file', () => {
    const profile = auditor.auditPhoneNumber('+971509997777', {
      ownerName: 'Mariam Al Qasimi',
      cluster: 'Pacifica',
      notes: 'Owner provided Title Deed and photos via WhatsApp',
    });

    expect(profile.lifecycleStage).toBe('STAGE_2_DOCS_PHOTOS_SHARED');
    expect(profile.hasSharedDocs).toBe(true);
    expect(profile.hasSharedPhotos).toBe(true);
    expect(profile.recommendedCampaignTrack).toBe('TRACK_VERIFIED_LISTING_READY_TENANT_PITCH');
  });

  it('correctly classifies STAGE_3_MISSED_OPPORTUNITY when rented by competitor', () => {
    const profile = auditor.auditPhoneNumber('+971509998888', {
      ownerName: 'Tariq Al Suwaidi',
      cluster: 'Clivia',
      notes: 'Rented by competitor agency last quarter',
    });

    expect(profile.lifecycleStage).toBe('STAGE_3_MISSED_OPPORTUNITY');
    expect(profile.recommendedCampaignTrack).toBe('TRACK_MISSED_OPPORTUNITY_RELINK');
  });

  it('correctly classifies STAGE_6_LOST_CLIENT_WINBACK for past client rented by competitor', () => {
    const profile = auditor.auditPhoneNumber('+971509999999', {
      ownerName: 'Khalfan Al Falasi',
      cluster: 'Amargo',
      notes: 'Past lease by White Caves, currently rented by competitor',
    });

    expect(profile.lifecycleStage).toBe('STAGE_6_LOST_CLIENT_WINBACK');
    expect(profile.recommendedCampaignTrack).toBe('TRACK_WINBACK_PREVIOUS_HAPPY_CLIENT');
  });

  it('audits a batch of DAMAC Hills 2 owners with zero unapproved sends', () => {
    const batch = auditor.auditDamacHills2Owners([
      { ownerPhone: '+971501110001', ownerName: 'Owner 1', cluster: 'Camelia' },
      { ownerPhone: '+971501110002', ownerName: 'Owner 2', cluster: 'Vardon', notes: 'Title Deed received' },
      { ownerPhone: '+971501110003', ownerName: 'Owner 3', cluster: 'Zinnia', notes: 'Active lease', daysUntilExpiry: 60 },
    ]);

    expect(batch).toHaveLength(3);
    batch.forEach((p: any) => {
      expect(p.requiresManualApproval).toBe(true);
    });
  });
});
