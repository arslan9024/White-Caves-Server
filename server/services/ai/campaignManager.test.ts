import { describe, it, expect } from 'vitest';
import { resolveCampaignManager } from './leadDeduplicator.fp.js';
import { applyAiGuardrail } from './aiGuardrail.fp.js';

describe('resolveCampaignManager', () => {
  it('routes The Valley / dina-colson to Dina Colson', () => {
    expect(resolveCampaignManager({ community: 'the-valley' })).toEqual({
      campaignManagerId: 'dina-colson',
      campaignManagerName: 'Dina Colson',
      community: 'the-valley',
    });
    expect(resolveCampaignManager({ campaignManager: 'dina-colson' })?.campaignManagerId).toBe('dina-colson');
    expect(resolveCampaignManager({ tags: ['The Valley'] })?.campaignManagerId).toBe('dina-colson');
  });

  it('routes DAMAC Hills 2 / Akoya / yamina-belkasem to Yamina Belkasem', () => {
    expect(resolveCampaignManager({ community: 'damac-hills-2' })).toEqual({
      campaignManagerId: 'yamina-belkasem',
      campaignManagerName: 'Yamina Belkasem',
      community: 'damac-hills-2',
    });
    expect(resolveCampaignManager({ campaignManager: 'yamina-belkasem' })?.campaignManagerId).toBe('yamina-belkasem');
    expect(resolveCampaignManager({ tags: ['akoya'] })?.campaignManagerId).toBe('yamina-belkasem');
  });

  it('returns null when no dedicated campaign manager matches', () => {
    expect(resolveCampaignManager({ community: 'downtown-dubai' })).toBeNull();
    expect(resolveCampaignManager({})).toBeNull();
  });
});

describe('applyAiGuardrail OFFPLAN_PROMISE', () => {
  it('flags and sanitizes unauthorized off-plan ROI or handover promises', () => {
    const res = applyAiGuardrail('Buy in The Valley with guaranteed ROI and handover guaranteed in Q4!');
    expect(res.triggerHumanTakeover).toBe(true);
    expect(res.violations).toContain('Unauthorized off-plan ROI or handover promise');
    expect(res.sanitizedMessage).not.toMatch(/guaranteed roi/i);
    expect(res.sanitizedMessage).toContain('Projected returns and handover timelines are indicative');
  });
});
