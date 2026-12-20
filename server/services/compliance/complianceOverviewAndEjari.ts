import { prisma } from '../../database.js';
import logger from '../../utils/logger.js';
import type { ComplianceOverview } from './complianceService.js';

const db = prisma as unknown as Record<string, any>;

// ─── Compliance Overview ─────────────────────────────────────────────────

/**
 * Get overall compliance dashboard data.
 * Aggregates BRN status, Ejari registration, and document compliance.
 */
export async function getComplianceOverview(): Promise<ComplianceOverview> {
  const now = new Date();
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  // BRN Compliance
  const agents = await db.user.findMany({
    where: { role: { in: ['agent', 'owner'] }, status: 'active' },
    select: { brnNumber: true, brnExpiry: true },
  });

  const brnStats = { total: agents.length, valid: 0, expiringSoon: 0, expired: 0, notSet: 0 };
  for (const agent of agents) {
    if (!agent.brnNumber || !agent.brnExpiry) {
      brnStats.notSet++;
    } else if (agent.brnExpiry < now) {
      brnStats.expired++;
    } else if (agent.brnExpiry < thirtyDaysFromNow) {
      brnStats.expiringSoon++;
    } else {
      brnStats.valid++;
    }
  }

  // Ejari Compliance
  const leases = await db.lease.findMany({
    where: { status: { in: ['active', 'expiring'] } },
    select: { ejariStatus: true },
  });

  const ejariStats = { totalLeases: leases.length, registered: 0, pending: 0, expired: 0 };
  for (const lease of leases) {
    if (lease.ejariStatus === 'registered') ejariStats.registered++;
    else if (lease.ejariStatus === 'expired') ejariStats.expired++;
    else ejariStats.pending++;
  }

  // Document Compliance
  const [totalProps, propsWithDocs] = await Promise.all([
    db.property.count({ where: { status: { not: 'off_market' } } }),
    db.property.count({
      where: { status: { not: 'off_market' }, images: { isEmpty: false } },
    }),
  ]);

  const brnPct =
    brnStats.total > 0
      ? Math.round(((brnStats.valid + brnStats.expiringSoon) / brnStats.total) * 100)
      : 100;
  const ejariPct =
    ejariStats.totalLeases > 0
      ? Math.round((ejariStats.registered / ejariStats.totalLeases) * 100)
      : 100;
  const docPct = totalProps > 0 ? Math.round((propsWithDocs / totalProps) * 100) : 100;

  return {
    brnCompliance: { ...brnStats, percentage: brnPct },
    ejariCompliance: { ...ejariStats, percentage: ejariPct },
    documentCompliance: {
      totalProperties: totalProps,
      withDocuments: propsWithDocs,
      percentage: docPct,
    },
    overallScore: Math.round((brnPct + ejariPct + docPct) / 3),
  };
}

// ─── Ejari Status Management ─────────────────────────────────────────────

/**
 * Update Ejari status for a lease.
 */
export async function updateEjariStatus(
  leaseId: string,
  ejariData: {
    ejariNumber?: string;
    ejariStatus?: string;
    ejariRegistrationDate?: Date;
    ejariExpiryDate?: Date;
  }
): Promise<unknown> {
  const lease = await db.lease.findUnique({ where: { id: leaseId } });
  if (!lease) throw new Error('Lease not found');

  const updated = await db.lease.update({
    where: { id: leaseId },
    data: {
      ejariNumber: ejariData.ejariNumber ?? lease.ejariNumber,
      ejariStatus: ejariData.ejariStatus ?? lease.ejariStatus,
      ejariRegistrationDate: ejariData.ejariRegistrationDate ?? lease.ejariRegistrationDate,
      ejariExpiryDate: ejariData.ejariExpiryDate ?? lease.ejariExpiryDate,
    },
  });

  logger.info('Ejari status updated', {
    leaseId,
    ejariNumber: updated.ejariNumber,
    ejariStatus: updated.ejariStatus,
  });
  return updated;
}

