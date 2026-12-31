import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFindUnique = vi.fn();
const mockLeadUpdate = vi.fn();
const mockMetricFindFirst = vi.fn();
const mockMetricUpdate = vi.fn();
const mockMetricCreate = vi.fn();

vi.mock('../db.js', () => ({
  prisma: {
    socialPost: {
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
      findMany: vi.fn().mockResolvedValue([]),
    },
    lead: {
      update: (...args: unknown[]) => mockLeadUpdate(...args),
    },
    socialCampaignMetric: {
      findFirst: (...args: unknown[]) => mockMetricFindFirst(...args),
      update: (...args: unknown[]) => mockMetricUpdate(...args),
      create: (...args: unknown[]) => mockMetricCreate(...args),
    },
  },
}));

import { SocialAttributionService } from '../services/marketing/socialAttribution.service.js';

describe('SocialAttributionService (WhatsApp Linda UTM Attribution)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('links inbound lead to SocialPost by utm_campaign and increments leadsGenerated', async () => {
    mockFindUnique.mockResolvedValue({
      id: 'post_1',
      utmCampaign: 'wc_instagram_victoria',
    });
    mockMetricFindFirst.mockResolvedValue(null);

    const svc = new SocialAttributionService();
    const res = await svc.attributeLeadByUtm('lead_99', 'wc_instagram_victoria');

    expect(res.ok).toBe(true);
    expect(res.status).toBe('LINKED');
    expect(res.linkedPostId).toBe('post_1');
    expect(mockLeadUpdate).toHaveBeenCalledWith({
      where: { id: 'lead_99' },
      data: {
        sourceSocialPostId: 'post_1',
        utmCampaign: 'wc_instagram_victoria',
      },
    });
    expect(mockMetricCreate).toHaveBeenCalledTimes(1);
  });

  it('records closed deal commission on SocialCampaignMetric', async () => {
    mockFindUnique.mockResolvedValue({ id: 'post_1' });
    mockMetricFindFirst.mockResolvedValue({ id: 'metric_1' });

    const svc = new SocialAttributionService();
    const ok = await svc.recordDealCommission('wc_instagram_victoria', 32000);

    expect(ok).toBe(true);
    expect(mockMetricUpdate).toHaveBeenCalledWith({
      where: { id: 'metric_1' },
      data: {
        closedDealsCount: { increment: 1 },
        grossCommissionAed: { increment: 32000 },
      },
    });
  });
});
