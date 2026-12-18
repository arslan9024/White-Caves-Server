import { describe, expect, it, vi } from 'vitest';
import {
  buildSurvivorshipMergePlan,
  classifyQuarantinedPhone,
  DUPLICATE_PHONE_COLLISION_TAG,
  groupDuplicateCollisionClusters,
  PHONE_QUARANTINED_TAG,
  type LeadDedupeRecord,
} from '../leadDedupeReview.fp.js';
import { LeadDedupeReviewService, type LeadDedupePrismaClient } from '../leadDedupeReview.service.js';

function makeLead(overrides: Partial<LeadDedupeRecord> & { id: string }): LeadDedupeRecord {
  return {
    name: 'Test Lead',
    email: null,
    phone: '+971505760056',
    tenantPhone: null,
    status: 'NEW',
    source: 'WHATSAPP_LINDA',
    score: 50,
    budget: null,
    notes: null,
    tags: [DUPLICATE_PHONE_COLLISION_TAG],
    roles: [],
    isPastClient: false,
    community: null,
    linkedPropertyId: null,
    createdAt: new Date('2025-01-01T00:00:00Z'),
    dealHistoryCount: 0,
    ...overrides,
  };
}

describe('leadDedupeReview.fp', () => {
  it('groups duplicate phone collisions by normalized E.164 and ranks survivor by deal history', () => {
    const a = makeLead({
      id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
      phone: '050 576 0056',
      dealHistoryCount: 0,
      roles: ['TENANT'],
    });
    const b = makeLead({
      id: 'bbbbbbbbbbbbbbbbbbbbbbbb',
      phone: '+971505760056',
      dealHistoryCount: 8,
      roles: ['LANDLORD'],
    });

    const clusters = groupDuplicateCollisionClusters([a, b]);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].suggestedSurvivorId).toBe(b.id);
    expect(clusters[0].duplicateIds).toEqual([a.id]);
    expect(clusters[0].canonicalPhoneMasked).toBe('971***056');
  });

  it('preserves landlord/tenant/buyer/seller roles, tags, and canonical E.164 in survivorship plan', () => {
    const survivor = makeLead({
      id: 'bbbbbbbbbbbbbbbbbbbbbbbb',
      phone: '0505760056',
      roles: ['LANDLORD'],
      tags: [DUPLICATE_PHONE_COLLISION_TAG, 'dh2_owner'],
      score: 70,
    });
    const dup = makeLead({
      id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
      phone: '+971505760056',
      email: 'client@whitecaves.ae',
      roles: ['BUYER'],
      tags: [DUPLICATE_PHONE_COLLISION_TAG, 'TENANT', 'vip'],
      isPastClient: true,
      score: 85,
    });

    const plan = buildSurvivorshipMergePlan(survivor, [dup]);
    expect(plan.canonicalPhoneE164).toBe('+971505760056');
    expect(plan.mergedRoles).toEqual(expect.arrayContaining(['LANDLORD', 'BUYER', 'TENANT']));
    expect(plan.mergedTags).not.toContain(DUPLICATE_PHONE_COLLISION_TAG);
    expect(plan.mergedTags).toEqual(expect.arrayContaining(['dh2_owner', 'vip']));
    expect(plan.mergedEmail).toBe('client@whitecaves.ae');
    expect(plan.mergedIsPastClient).toBe(true);
    expect(plan.mergedScore).toBe(85);
  });

  it('classifies quarantined phones into RECOVERABLE_UAE, RECOVERABLE_INTL, LANDLINE, SHORT_CODE, INVALID', () => {
    expect(classifyQuarantinedPhone('0501234567').classification).toBe('RECOVERABLE_UAE');
    expect(classifyQuarantinedPhone('+447911123456').classification).toBe('RECOVERABLE_INTL');
    expect(classifyQuarantinedPhone('043211234').classification).toBe('LANDLINE');
    expect(classifyQuarantinedPhone('800123').classification).toBe('SHORT_CODE');
    expect(classifyQuarantinedPhone('').classification).toBe('INVALID');
  });
});

describe('LeadDedupeReviewService', () => {
  it('merges duplicate cluster, repoints relations, and masks phone in result', async () => {
    const survivor = makeLead({ id: 'bbbbbbbbbbbbbbbbbbbbbbbb', roles: ['LANDLORD'] });
    const dup = makeLead({ id: 'aaaaaaaaaaaaaaaaaaaaaaaa', roles: ['TENANT'] });

    const update = vi.fn().mockResolvedValue(survivor);
    const updateMany = vi.fn().mockResolvedValue({ count: 2 });
    const mockDb: LeadDedupePrismaClient = {
      lead: {
        findMany: vi.fn().mockResolvedValue([survivor, dup]),
        findUnique: vi.fn().mockResolvedValue(survivor),
        count: vi.fn().mockResolvedValue(2),
        update,
      },
      activity: { updateMany },
      offer: { updateMany },
    };

    const service = new LeadDedupeReviewService(mockDb);
    const res = await service.mergeDuplicateCluster({
      survivorId: survivor.id,
      duplicateIds: [dup.id],
      actorId: 'admin-1',
    });

    expect(res.survivorId).toBe(survivor.id);
    expect(res.mergedDuplicateIds).toEqual([dup.id]);
    expect(res.canonicalPhoneMasked).toBe('971***056');
    expect(res.preservedRoles).toEqual(expect.arrayContaining(['LANDLORD', 'TENANT']));
    expect(res.repointedRelations).toBe(4);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('recovers a quarantined UAE phone lead and removes phone_quarantined tag', async () => {
    const quarantined = makeLead({
      id: 'cccccccccccccccccccccccc',
      phone: '0509876543',
      tags: [PHONE_QUARANTINED_TAG],
    });
    const update = vi.fn().mockResolvedValue(quarantined);
    const mockDb: LeadDedupePrismaClient = {
      lead: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(quarantined),
        count: vi.fn().mockResolvedValue(1),
        update,
      },
    };

    const service = new LeadDedupeReviewService(mockDb);
    const res = await service.resolveQuarantinedLead({
      leadId: quarantined.id,
      action: 'RECOVER',
      actorId: 'admin-1',
    });

    expect(res.action).toBe('RECOVER');
    expect(res.classification).toBe('RECOVERABLE_UAE');
    expect(res.resolvedPhoneMasked).toBe('971***543');
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: quarantined.id },
        data: expect.objectContaining({ phone: '+971509876543', tenantPhone: '+971509876543' }),
      }),
    );
  });
});
