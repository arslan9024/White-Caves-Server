import { describe, it, expect } from 'vitest';
import { NinaAreaTargetManager } from './ninaAreaTargetManager.js';

describe('NinaAreaTargetManager — Exact Area Targets & Play/Pause Controls', () => {
  const manager = new NinaAreaTargetManager();

  it('counts verified unique property owners for DAMAC Hills 2 without guessing', () => {
    const result = manager.countDamacHills2VerifiedTargets();
    expect(result.total).toBe(7945);
    expect(Array.isArray(result.uniquePhones)).toBe(true);
    expect(result.uniquePhones.length).toBe(result.total);
    for (const phone of result.uniquePhones) {
      expect(phone).toMatch(/^\+971/);
    }
  });

  it('creates and organizes a multi-part campaign for DAMAC Hills 2 in paused state', () => {
    const campaign = manager.getOrCreateAreaCampaign('DAMAC_HILLS_2');
    expect(campaign.area).toBe('DAMAC_HILLS_2');
    expect(campaign.status).toBe('paused');
    expect(campaign.parts).toHaveLength(3);
    expect(campaign.totalUniqueOwnersCount).toBeGreaterThan(0);
  });

  it('supports isolated play and pause for individual parts without disturbing other parts', () => {
    const campaign = manager.getOrCreateAreaCampaign('DAMAC_HILLS_2');

    // Run Part 1 only (Discovery)
    manager.setCampaignStatus(campaign.campaignId, 'running', 'part-1-discovery-greeting');
    // Ensure Part 2 remains paused
    manager.setCampaignStatus(campaign.campaignId, 'paused', 'part-2-docs-and-listing');

    const updated = manager.getOrCreateAreaCampaign('DAMAC_HILLS_2');
    const p1 = updated.parts.find((p: any) => p.partId === 'part-1-discovery-greeting');
    const p2 = updated.parts.find((p: any) => p.partId === 'part-2-docs-and-listing');
    const p3 = updated.parts.find((p: any) => p.partId === 'part-3-renewal-winback');

    expect(p1?.status).toBe('running');
    expect(p2?.status).toBe('paused');
    expect(p3?.status).toBe('paused');

    // Pausing the area status does not mutate the sub-parts
    manager.setCampaignStatus(campaign.campaignId, 'paused');
    const reloaded = manager.getOrCreateAreaCampaign('DAMAC_HILLS_2');
    const reloadedP1 = reloaded.parts.find((p: any) => p.partId === 'part-1-discovery-greeting');
    expect(reloadedP1?.status).toBe('running');
  });
});
