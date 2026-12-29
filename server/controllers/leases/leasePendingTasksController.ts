/**
 * leasePendingTasksController.ts
 * Aggregates pending PDC cheque deposits and upcoming lease renewals for the MD / Landlord / Agent dashboard.
 */

import { Response } from 'express';
import { prisma } from '../../database.js';
import { AppError } from '../../middleware/errorHandler.js';
import type { AuthRequest } from '../../middleware/auth.js';

const MD_PRIVILEGED_ROLES = new Set(['MD', 'ADMIN', 'SUPER_ADMIN', 'MANAGING_DIRECTOR']);

export interface PendingTaskItem {
  id: string;
  kind: 'cheque_deposit' | 'lease_renewal';
  urgency: 'overdue' | 'due_soon' | 'this_week' | 'upcoming';
  dueDate: string;
  title: string;
  subtitle: string;
  leaseId: string;
  pdcId?: string;
  amountAED?: number;
  chequeNumber?: string;
  bankName?: string;
  status: string;
}

function classifyUrgency(dueDate: Date, now: Date): PendingTaskItem['urgency'] {
  const diffMs = dueDate.getTime() - now.getTime();
  const diffDays = diffMs / (1000 * 60 * 60 * 24);
  if (diffDays < 0) return 'overdue';
  if (diffDays <= 2) return 'due_soon';
  if (diffDays <= 7) return 'this_week';
  return 'upcoming';
}

export async function getPendingLeaseTasks(req: AuthRequest, res: Response): Promise<void> {
  const userId = req.user?.id;
  if (!userId) throw new AppError('Authentication required', 401);

  const role = (req.user?.role ?? '').toUpperCase();
  const isPrivileged = MD_PRIVILEGED_ROLES.has(role);

  const chequeDays = Math.max(1, parseInt(req.query.chequeDays as string) || 14);
  const renewalDays = Math.max(1, parseInt(req.query.renewalDays as string) || 30);

  const now = new Date();
  const chequeCutoff = new Date(now);
  chequeCutoff.setDate(chequeCutoff.getDate() + chequeDays);

  const renewalCutoff = new Date(now);
  renewalCutoff.setDate(renewalCutoff.getDate() + renewalDays);

  const leaseScope = isPrivileged
    ? {}
    : { OR: [{ tenantId: userId }, { landlordId: userId }] };

  const [pendingPdcs, expiringLeases] = await Promise.all([
    prisma.pDCSchedule.findMany({
      where: {
        status: { in: ['pending', 'upcoming', 'overdue', 'bounced'] },
        dueDate: { lte: chequeCutoff },
        lease: leaseScope,
      },
      include: {
        lease: {
          select: {
            id: true,
            leaseNumber: true,
            property: { select: { id: true, title: true, location: true } },
            tenant: { select: { id: true, name: true, phone: true } },
            landlord: { select: { id: true, name: true, phone: true } },
          },
        },
      },
      orderBy: { dueDate: 'asc' },
      take: 100,
    }),
    prisma.lease.findMany({
      where: {
        ...leaseScope,
        status: { in: ['active', 'expiring'] },
        endDate: { lte: renewalCutoff },
      },
      include: {
        property: { select: { id: true, title: true, location: true } },
        tenant: { select: { id: true, name: true, phone: true } },
        landlord: { select: { id: true, name: true, phone: true } },
      },
      orderBy: { endDate: 'asc' },
      take: 100,
    }),
  ]);

  const tasks: PendingTaskItem[] = [
    ...pendingPdcs.map((pdc) => ({
      id: `pdc-${pdc.id}`,
      kind: 'cheque_deposit' as const,
      urgency: classifyUrgency(pdc.dueDate, now),
      dueDate: pdc.dueDate.toISOString(),
      title: `Deposit Cheque #${pdc.chequeNumber} — ${pdc.lease.property?.title ?? 'Managed Property'}`,
      subtitle: `${pdc.bankName} · Tenant: ${pdc.lease.tenant?.name ?? 'N/A'} · Landlord: ${pdc.lease.landlord?.name ?? 'N/A'}`,
      leaseId: pdc.leaseId,
      pdcId: pdc.id,
      amountAED: pdc.amountAED ?? pdc.amount,
      chequeNumber: pdc.chequeNumber,
      bankName: pdc.bankName,
      status: pdc.status,
    })),
    ...expiringLeases.map((lease) => ({
      id: `renewal-${lease.id}`,
      kind: 'lease_renewal' as const,
      urgency: classifyUrgency(lease.endDate, now),
      dueDate: lease.endDate.toISOString(),
      title: `Tenancy Renewal — ${lease.property?.title ?? 'Managed Property'}`,
      subtitle: `Tenant: ${lease.tenant?.name ?? 'N/A'} · Landlord: ${lease.landlord?.name ?? 'N/A'}`,
      leaseId: lease.id,
      status: lease.status,
    })),
  ].sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());

  const summary = {
    total: tasks.length,
    overdue: tasks.filter((t) => t.urgency === 'overdue').length,
    dueSoon: tasks.filter((t) => t.urgency === 'due_soon').length,
    thisWeek: tasks.filter((t) => t.urgency === 'this_week').length,
  };

  res.json({
    success: true,
    data: tasks,
    summary,
  });
}
