import type { PrismaClient } from '@prisma/client';
import {
  canUnlockClosedPaid,
  computeWorkPackageRollup,
  shouldClawbackLeadToDiana,
  type RupTaskState,
} from './rupRollup.fp.js';

export class RupOrchestratorService {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Verify or fail an atomic RUP task and roll up status to its parent WorkPackage.
   */
  async updateTaskStatus(
    taskId: string,
    status: 'VERIFIED' | 'FAILED',
    proofPayload?: Record<string, unknown>,
    failureReason?: string,
  ) {
    const updatedTask = await (this.prisma as unknown as Record<string, any>).rupTaskExecution.update({
      where: { id: taskId },
      data: {
        status,
        proofPayload: proofPayload ?? undefined,
        failureReason: failureReason ?? undefined,
        verifiedAt: status === 'VERIFIED' ? new Date() : null,
      },
    });

    const siblingTasks = await (this.prisma as unknown as Record<string, any>).rupTaskExecution.findMany({
      where: { workPackageId: updatedTask.workPackageId },
      select: { status: true },
    });

    const rollup = computeWorkPackageRollup(
      siblingTasks.map((t: { status: string }) => ({ status: t.status as RupTaskState })),
    );

    const updatedPackage = await (this.prisma as unknown as Record<string, any>).workPackage.update({
      where: { id: updatedTask.workPackageId },
      data: {
        status: rollup.status,
        verifiedTasks: rollup.verifiedCount,
      },
    });

    return { task: updatedTask, workPackage: updatedPackage };
  }

  /**
   * Sweep SQL_QUALIFIED leads with 0 broker touchpoints after 120 minutes and claw back to Diana.
   */
  async runLeadClawbackSweep(now = new Date()): Promise<{ clawedBackLeadIds: string[] }> {
    const candidates = await (this.prisma as unknown as Record<string, any>).lead.findMany({
      where: {
        status: 'SQL_QUALIFIED',
        assignedTo: { not: 'DIANA' },
      },
      select: {
        id: true,
        updatedAt: true,
        touchpointCount: true,
      },
    });

    const clawedBackLeadIds: string[] = [];
    for (const lead of candidates) {
      const shouldClawback = shouldClawbackLeadToDiana({
        qualifiedAt: lead.updatedAt,
        now,
        brokerTouchpoints: lead.touchpointCount ?? 0,
      });

      if (shouldClawback) {
        await (this.prisma as unknown as Record<string, any>).lead.update({
          where: { id: lead.id },
          data: { assignedTo: 'DIANA' },
        });
        clawedBackLeadIds.push(lead.id);
      }
    }

    return { clawedBackLeadIds };
  }

  /**
   * Finance & VAT Gate: Unlock CLOSED_PAID only when PENDING_COLLECTION + VAT + Payment Cleared.
   */
  async unlockDealClosedPaid(dealId: string) {
    const lifecycle = await (this.prisma as unknown as Record<string, any>).dealLifecycle.findUnique({
      where: { dealId },
    });

    if (!lifecycle) {
      throw new Error(`DealLifecycle not found for dealId=${dealId}`);
    }

    if (
      !canUnlockClosedPaid({
        masterStatus: lifecycle.masterStatus,
        vatInvoiceIssued: lifecycle.vatInvoiceIssued,
        paymentCleared: lifecycle.paymentCleared,
      })
    ) {
      throw new Error(
        `VAT/Collection Gate blocked CLOSED_PAID for dealId=${dealId}: requires PENDING_COLLECTION, vatInvoiceIssued=true, paymentCleared=true`,
      );
    }

    return (this.prisma as unknown as Record<string, any>).dealLifecycle.update({
      where: { dealId },
      data: { masterStatus: 'CLOSED_PAID' },
    });
  }
}
