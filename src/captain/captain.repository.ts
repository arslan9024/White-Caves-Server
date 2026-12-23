import { prisma } from '../../server/database.js';
import { buildInventoryItemFromLead } from './captain.fp.js';
import type { CaptainRepository } from './captain.service.js';
import type {
  CaptainInventoryItem,
  CaptainLeadRecord,
  CaptainLeadStatus,
  CaptainOwnerLookupQuery,
  CaptainOwnerResult,
} from './captain.types.js';

export class PrismaCaptainRepository implements CaptainRepository {
  async findPropertyOwner(query: CaptainOwnerLookupQuery): Promise<CaptainOwnerResult | null> {
    const andConditions: Record<string, unknown>[] = [];

    if (query.area) {
      andConditions.push({
        OR: [
          { area: { contains: query.area, mode: 'insensitive' } },
          { community: { contains: query.area, mode: 'insensitive' } },
          { location: { contains: query.area, mode: 'insensitive' } },
        ],
      });
    }
    if (query.cluster) {
      andConditions.push({
        OR: [
          { cluster: { contains: query.cluster, mode: 'insensitive' } },
          { subCommunity: { contains: query.cluster, mode: 'insensitive' } },
          { clusterName: { contains: query.cluster, mode: 'insensitive' } },
        ],
      });
    }
    if (query.unitNumber) {
      andConditions.push({
        OR: [
          { unitNumber: { equals: query.unitNumber, mode: 'insensitive' } },
          { unitDoorNotation: { equals: query.unitNumber, mode: 'insensitive' } },
        ],
      });
    }
    if (query.dewaPremiseNumber) {
      andConditions.push({
        OR: [
          { dewaPremiseNumber: query.dewaPremiseNumber },
          { dewaPremiseNo: query.dewaPremiseNumber },
        ],
      });
    }
    if (query.municipalityNumber) {
      andConditions.push({
        OR: [
          { municipalityNumber: query.municipalityNumber },
          { municipalityNo: query.municipalityNumber },
        ],
      });
    }
    if (query.registrationNumber) {
      andConditions.push({ registrationNo: query.registrationNumber });
    }

    const property = await prisma.property.findFirst({
      where: andConditions.length > 0 ? { AND: andConditions } : undefined,
      include: { landlord: true },
    });

    if (!property) return null;

    return {
      propertyId: property.id,
      area: property.area ?? property.community ?? query.area,
      cluster: property.cluster ?? property.subCommunity ?? property.clusterName ?? '',
      unitNumber: property.unitNumber ?? property.unitDoorNotation ?? '',
      dewaPremiseNumber: property.dewaPremiseNumber ?? property.dewaPremiseNo ?? null,
      municipalityNumber: property.municipalityNumber ?? property.municipalityNo ?? null,
      registrationNumber: property.registrationNo ?? null,
      ownerName: property.landlord?.fullName ?? 'Property Owner',
      ownerMobile: property.landlord?.phone ?? null,
      ownerEmail: property.landlord?.email ?? null,
    };
  }

  async claimLead(owner: CaptainOwnerResult, assignedTo: string): Promise<CaptainLeadRecord> {
    const created = await prisma.lead.create({
      data: {
        name: owner.ownerName,
        phone: owner.ownerMobile,
        email: owner.ownerEmail,
        status: 'NEW',
        source: 'CAPTAIN_PORTAL',
        community: owner.area,
        assignedAgent: assignedTo,
        linkedPropertyId: owner.propertyId || undefined,
        notes: `${owner.cluster} | Unit ${owner.unitNumber}`,
      },
    });

    return {
      id: created.id,
      propertyId: created.linkedPropertyId ?? owner.propertyId,
      area: owner.area,
      cluster: owner.cluster,
      unitNumber: owner.unitNumber,
      ownerName: created.name,
      ownerMobile: created.phone ?? null,
      ownerEmail: created.email ?? null,
      status: created.status as CaptainLeadStatus,
      assignedTo: created.assignedAgent ?? assignedTo,
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  async listLeads(assignedTo: string): Promise<CaptainLeadRecord[]> {
    const rows = await prisma.lead.findMany({
      where: { source: 'CAPTAIN_PORTAL', assignedAgent: assignedTo },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });

    return rows.map((row) => {
      const [clusterPart = '', unitPart = ''] = (row.notes ?? '').split('|').map((s) => s.trim());
      return {
        id: row.id,
        propertyId: row.linkedPropertyId ?? '',
        area: row.community ?? '',
        cluster: clusterPart,
        unitNumber: unitPart.replace(/^Unit\s+/i, ''),
        ownerName: row.name,
        ownerMobile: row.phone ?? null,
        ownerEmail: row.email ?? null,
        status: row.status as CaptainLeadStatus,
        assignedTo: row.assignedAgent ?? assignedTo,
        updatedAt: row.updatedAt.toISOString(),
      };
    });
  }

  async updateLeadStatus(
    leadId: string,
    status: CaptainLeadStatus,
  ): Promise<{ lead: CaptainLeadRecord; inventory: CaptainInventoryItem | null } | null> {
    const existing = await prisma.lead.findUnique({ where: { id: leadId } });
    if (!existing) return null;

    const updated = await prisma.lead.update({
      where: { id: leadId },
      data: { status },
    });

    if (
      (status === 'AVAILABLE_FOR_RENT' || status === 'AVAILABLE_FOR_SALE') &&
      updated.linkedPropertyId
    ) {
      await prisma.property.update({
        where: { id: updated.linkedPropertyId },
        data: {
          purpose: status === 'AVAILABLE_FOR_RENT' ? 'RENT' : 'SALE',
          status: 'available',
        },
      });
    }

    const [clusterPart = '', unitPart = ''] = (updated.notes ?? '').split('|').map((s) => s.trim());
    const lead: CaptainLeadRecord = {
      id: updated.id,
      propertyId: updated.linkedPropertyId ?? '',
      area: updated.community ?? '',
      cluster: clusterPart,
      unitNumber: unitPart.replace(/^Unit\s+/i, ''),
      ownerName: updated.name,
      ownerMobile: updated.phone ?? null,
      ownerEmail: updated.email ?? null,
      status: updated.status as CaptainLeadStatus,
      assignedTo: updated.assignedAgent ?? 'Mr. Jerry',
      updatedAt: updated.updatedAt.toISOString(),
    };

    return {
      lead,
      inventory: buildInventoryItemFromLead(lead),
    };
  }

  async listInventory(purpose: 'RENT' | 'SALE'): Promise<CaptainInventoryItem[]> {
    const properties = await prisma.property.findMany({
      where: {
        purpose,
        status: { in: ['available', 'AVAILABLE'] },
      },
      include: { landlord: true },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });

    return properties.map((prop) => ({
      id: prop.id,
      leadId: prop.id,
      area: prop.area ?? prop.community ?? '',
      cluster: prop.cluster ?? prop.subCommunity ?? prop.clusterName ?? '',
      unitNumber: prop.unitNumber ?? prop.unitDoorNotation ?? '',
      ownerName: prop.landlord?.fullName ?? 'Property Owner',
      ownerMobile: prop.landlord?.phone ?? null,
      purpose,
      status: prop.status,
      updatedAt: prop.updatedAt.toISOString(),
    }));
  }
}
