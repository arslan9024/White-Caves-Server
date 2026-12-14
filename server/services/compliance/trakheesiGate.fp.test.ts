import { describe, expect, it } from 'vitest';
import { applyTrakheesiGate } from './trakheesiGate.fp.js';
import { generatePortalXmlFeed } from '../syndication/portalXmlFeed.fp.js';
import { formatMorningBriefingText } from '../orchestrator/morningBriefing.scheduler.js';

describe('trakheesiGate.fp', () => {
  const now = new Date('2026-12-15T00:00:00Z');

  it('blocks expired or missing permits and queues 90-day RERA renewal alerts', () => {
    const result = applyTrakheesiGate(
      [
        {
          id: 'p1',
          title: 'Active 120d',
          trakheesiPermitNo: 'TRK-1001',
          trakheesiExpiryDate: '2027-04-20T00:00:00Z',
        },
        {
          id: 'p2',
          title: 'Expiring 45d',
          trakheesiPermitNo: 'TRK-1002',
          trakheesiExpiryDate: '2027-01-29T00:00:00Z',
        },
        {
          id: 'p3',
          title: 'Expired',
          trakheesiPermitNo: 'TRK-1003',
          trakheesiExpiryDate: '2026-12-01T00:00:00Z',
        },
        {
          id: 'p4',
          title: 'Missing',
          trakheesiPermitNo: '',
        },
      ],
      now,
    );

    expect(result.eligible.map((x) => x.id)).toEqual(['p1', 'p2']);
    expect(result.blocked.map((x) => x.id)).toEqual(['p3', 'p4']);
    expect(result.morningBriefingAlerts).toHaveLength(3);
    expect(result.morningBriefingAlerts[0].reason).toBe('RERA_90_DAY_RENEWAL_DUE');
    expect(result.morningBriefingAlerts[1].reason).toBe('EXPIRED_PERMIT');
    expect(result.morningBriefingAlerts[2].reason).toBe('MISSING_PERMIT');
  });

  it('excludes expired permits from portal XML and includes 14-day & 90-day alerts in Morning Briefing', () => {
    const xml = generatePortalXmlFeed(
      [
        {
          id: 'listing-valid-0001',
          trakheesiPermit: 'TRK-VALID',
          trakheesiExpiresAt: '2027-04-20T00:00:00Z',
          status: 'AVAILABLE',
          community: 'DAMAC Hills 2',
          subcommunity: 'Akoya',
          propertyType: 'Villa',
          bedrooms: 3,
          bathrooms: 3,
          areaSqft: 1800,
          annualRentAed: 120000,
          titleEn: 'Valid Villa',
          descriptionEn: 'Valid listing',
          mainPhotoUrl: 'https://example.com/1.jpg',
          photoUrls: [],
          agentName: 'Agent',
          agentPhone: '+971500000000',
          agentEmail: 'agent@whitecaves.ae',
          branchName: 'HQ',
          reraPermitNo: 'RERA-1',
        },
        {
          id: 'listing-expired-0002',
          trakheesiPermit: 'TRK-EXP',
          trakheesiExpiresAt: '2026-12-01T00:00:00Z',
          status: 'AVAILABLE',
          community: 'DAMAC Hills 2',
          subcommunity: 'Akoya',
          propertyType: 'Villa',
          bedrooms: 3,
          bathrooms: 3,
          areaSqft: 1800,
          annualRentAed: 120000,
          titleEn: 'Expired Villa',
          descriptionEn: 'Expired listing',
          mainPhotoUrl: 'https://example.com/2.jpg',
          photoUrls: [],
          agentName: 'Agent',
          agentPhone: '+971500000000',
          agentEmail: 'agent@whitecaves.ae',
          branchName: 'HQ',
          reraPermitNo: 'RERA-2',
        },
      ],
      now,
    );

    expect(xml).toContain('listing-valid-0001');
    expect(xml).not.toContain('listing-expired-0002');

    const briefing = formatMorningBriefingText(
      [],
      12,
      [
        { id: 'p-14d', trakheesiPermitNo: 'TRK-14D', trakheesiExpiryDate: '2026-12-25T00:00:00Z' },
        { id: 'p-90d', trakheesiPermitNo: 'TRK-90D', trakheesiExpiryDate: '2027-02-01T00:00:00Z' },
      ],
      now,
    );
    expect(briefing).toContain('TRAKHEESI_14_DAY_EXPIRY_DUE');
    expect(briefing).toContain('RERA_90_DAY_RENEWAL_DUE');
  });
});
