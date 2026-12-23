import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PrismaCaptainRepository } from './captain.repository.js';
import { prisma } from '../../server/database.js';

vi.mock('../../server/database.js', () => ({
  prisma: {
    property: {
      findFirst: vi.fn(),
    },
    lead: {
      create: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
  },
}));

describe('PrismaCaptainRepository', () => {
  let repo: PrismaCaptainRepository;

  beforeEach(() => {
    vi.clearAllMocks();
    repo = new PrismaCaptainRepository();
  });

  it('findPropertyOwner returns mapped owner when property exists', async () => {
    vi.mocked(prisma.property.findFirst).mockResolvedValue({
      id: 'prop-1',
      area: 'Dubai Marina',
      community: 'Dubai Marina',
      cluster: 'Marina Gate',
      subCommunity: null,
      clusterName: null,
      unitNumber: '1204',
      unitDoorNotation: null,
      dewaPremiseNumber: 'DEWA-123',
      dewaPremiseNo: null,
      municipalityNumber: 'MUN-456',
      municipalityNo: null,
      registrationNo: 'REG-789',
      landlord: {
        fullName: 'Ahmed Al Maktoum',
        phone: '+971501234567',
        email: 'ahmed@example.com',
      },
    } as never);

    const result = await repo.findPropertyOwner({
      area: 'Dubai Marina',
      cluster: 'Marina Gate',
      unitNumber: '1204',
    });

    expect(result).toEqual({
      propertyId: 'prop-1',
      area: 'Dubai Marina',
      cluster: 'Marina Gate',
      unitNumber: '1204',
      dewaPremiseNumber: 'DEWA-123',
      municipalityNumber: 'MUN-456',
      registrationNumber: 'REG-789',
      ownerName: 'Ahmed Al Maktoum',
      ownerMobile: '+971501234567',
      ownerEmail: 'ahmed@example.com',
    });
  });

  it('findPropertyOwner returns null when property is not found', async () => {
    vi.mocked(prisma.property.findFirst).mockResolvedValue(null);

    const result = await repo.findPropertyOwner({ area: 'Nowhere' });
    expect(result).toBeNull();
  });

  it('claimLead creates a CAPTAIN_PORTAL lead and maps the response', async () => {
    const now = new Date('2026-12-23T11:00:00.000Z');
    vi.mocked(prisma.lead.create).mockResolvedValue({
      id: 'lead-1',
      linkedPropertyId: 'prop-1',
      name: 'Ahmed Al Maktoum',
      phone: '+971501234567',
      email: 'ahmed@example.com',
      status: 'NEW',
      assignedAgent: 'Mr. Jerry',
      updatedAt: now,
    } as never);

    const result = await repo.claimLead(
      {
        propertyId: 'prop-1',
        area: 'Dubai Marina',
        cluster: 'Marina Gate',
        unitNumber: '1204',
        dewaPremiseNumber: null,
        municipalityNumber: null,
        registrationNumber: null,
        ownerName: 'Ahmed Al Maktoum',
        ownerMobile: '+971501234567',
        ownerEmail: 'ahmed@example.com',
      },
      'Mr. Jerry'
    );

    expect(prisma.lead.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          source: 'CAPTAIN_PORTAL',
          assignedAgent: 'Mr. Jerry',
          linkedPropertyId: 'prop-1',
        }),
      })
    );
    expect(result.id).toBe('lead-1');
    expect(result.status).toBe('NEW');
    expect(result.updatedAt).toBe(now.toISOString());
  });
});
