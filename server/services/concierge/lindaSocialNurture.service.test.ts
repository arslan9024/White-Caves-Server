import { describe, expect, it, vi } from 'vitest';
import {
  LindaSocialNurtureService,
  type NurturePrismaPort,
} from './lindaSocialNurture.service';

describe('LindaSocialNurtureService', () => {
  it('creates a Viewing and increments SocialCampaignMetric.viewingsBooked on confirmation', async () => {
    const viewingCreate = vi.fn().mockResolvedValue({ id: 'view_123' });
    const socialPostFindUnique = vi.fn().mockResolvedValue({
      id: 'post_1',
      metrics: [{ id: 'metric_1' }],
    });
    const metricUpdate = vi
      .fn()
      .mockResolvedValue({ id: 'metric_1', viewingsBooked: 1 });
    const metricCreate = vi.fn();

    const mockPrisma: NurturePrismaPort = {
      viewing: { create: viewingCreate },
      socialPost: { findUnique: socialPostFindUnique },
      socialCampaignMetric: { update: metricUpdate, create: metricCreate },
    };

    const service = new LindaSocialNurtureService(mockPrisma);

    const step1 = service.advanceSession({
      sessionId: 'sess_1',
      prospectPhone: '+971501112233',
      prospectName: 'Layla Hassan',
      userId: 'user_1',
      propertyId: 'prop_1',
      agentId: 'agent_1',
      context: {
        utmCampaign: 'ig_reel_dh2_amargo',
        clusterName: 'Amargo, DAMAC Hills 2',
        layoutSpecs: '3BR · 1,700 sq.ft',
        bedrooms: 3,
        budgetAed: 125000,
        paymentMethod: 'CHEQUES',
        chequeCount: 2,
        moveInDate: '2027-02-15',
        proposedSlots: ['2027-01-06 11:00'],
      },
    });

    expect(step1.ok).toBe(true);
    expect(step1.data?.stage).toBe('STAGE_2_BUDGET_FINANCE');

    const confirmed = await service.confirmViewingSlot({
      sessionId: 'sess_1',
      scheduledAt: new Date('2027-01-06T11:00:00Z'),
      selectedSlotLabel: '2027-01-06 11:00',
    });

    expect(confirmed.ok).toBe(true);
    expect(confirmed.data?.viewingId).toBe('view_123');
    expect(viewingCreate).toHaveBeenCalledTimes(1);
    expect(metricUpdate).toHaveBeenCalledWith({
      where: { id: 'metric_1' },
      data: { viewingsBooked: { increment: 1 } },
    });
  });

  it('supports 1-click agent handoff', () => {
    const mockPrisma: NurturePrismaPort = {
      viewing: { create: vi.fn() },
      socialPost: { findUnique: vi.fn() },
      socialCampaignMetric: { update: vi.fn(), create: vi.fn() },
    };

    const service = new LindaSocialNurtureService(mockPrisma);
    service.advanceSession({
      sessionId: 'sess_2',
      prospectPhone: '+971509998877',
      prospectName: 'Omar Tariq',
      userId: 'user_2',
      propertyId: 'prop_2',
      context: {
        utmCampaign: 'tiktok_dh2_claret',
        clusterName: 'Claret, DAMAC Hills 2',
        layoutSpecs: '4BR · 2,200 sq.ft',
        proposedSlots: [],
      },
    });

    const handoff = service.handoffToAgent('sess_2', 'agent_senior_1');
    expect(handoff.ok).toBe(true);
    expect(handoff.data?.stage).toBe('HANDED_OFF');
    expect(handoff.data?.agentId).toBe('agent_senior_1');
  });
});
