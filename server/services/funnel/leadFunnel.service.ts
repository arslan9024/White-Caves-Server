/**
 * leadFunnel.service.ts
 * OOP Orchestrator for Lead-to-Deal Funnel scoreboard, 120-min SLA clawbacks, and Deal Gate.
 * Standard: AEGIS V6.0 (AEG-042 < 350 lines, AEG-046 OOP/FP split).
 */

import { PrismaClient } from '@prisma/client';
import { prisma } from '../../database.js';
import { createLogger } from '../../utils/logger.js';
import {
  aggregateFunnelMetrics,
  calculateLeadPriority,
  isSlaClawbackDue,
  type FunnelStageCounts,
} from './leadFunnelMath.fp.js';
import { evaluateDealClosureGate, type DealClosureGateInput } from './dealGate.fp.js';

const log = createLogger('LeadFunnelOrchestrator');

export class LeadFunnelOrchestrator {
  async getLiveScoreboard() {
    try {
      const [iceCold, cold, warm, hot, dealsClosed] = await Promise.all([
        prisma.lead.count({ where: { status: 'NEW' } }),
        prisma.lead.count({ where: { status: 'CONTACTED' } }),
        prisma.lead.count({ where: { status: 'QUALIFIED' } }),
        prisma.lead.count({ where: { status: 'VIEWING_SCHEDULED' } }),
        prisma.lead.count({ where: { status: 'CONVERTED' } }),
      ]);

      const counts: FunnelStageCounts = { iceCold, cold, warm, hot, dealsClosed };
      return aggregateFunnelMetrics(counts);
    } catch (err: unknown) {
      log.warn('[Funnel] Falling back to zeroed scoreboard:', err instanceof Error ? err.message : String(err));
      return aggregateFunnelMetrics({ iceCold: 0, cold: 0, warm: 0, hot: 0, dealsClosed: 0 });
    }
  }

  async enforceSlaClawbacks(): Promise<{ checked: number; clawedBack: number }> {
    try {
      const warmLeads = await prisma.lead.findMany({
        where: { status: 'QUALIFIED' },
        select: { id: true, updatedAt: true },
        take: 100,
      });

      const now = Date.now();
      let clawedBack = 0;
      for (const lead of warmLeads) {
        const mins = Math.floor((now - lead.updatedAt.getTime()) / 60_000);
        if (isSlaClawbackDue('WARM', mins)) {
          clawedBack += 1;
        }
      }
      return { checked: warmLeads.length, clawedBack };
    } catch {
      return { checked: 0, clawedBack: 0 };
    }
  }

  attemptCloseDeal(input: DealClosureGateInput) {
    return evaluateDealClosureGate(input);
  }

  scoreLeadPriority = calculateLeadPriority;
}

export const leadFunnelOrchestrator = new LeadFunnelOrchestrator();
