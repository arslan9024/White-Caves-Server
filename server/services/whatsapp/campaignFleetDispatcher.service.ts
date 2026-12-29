// ============================================================================
// FILE: White-Caves-Server/server/services/whatsapp/campaignFleetDispatcher.service.ts
// AEGIS V6.0 | Hybrid OOP Service (< 350 lines) | Yamina (DH2) & Dina (The Valley)
// ============================================================================

import type { PrismaClient } from '@prisma/client';
import {
  selectHealthyDispatchSim,
  type DispatchCandidateSim,
  type DispatchRole,
} from './selectHealthyDispatchSim.fp';

export type CampaignManagerId = 'YAMINA_BELKASEM_DH2' | 'DINA_COLSON_THE_VALLEY';

export interface OutboundCampaignJob {
  readonly jobId: string;
  readonly managerId: CampaignManagerId;
  readonly community: 'DAMAC Hills 2' | 'The Valley';
  readonly recipientPhone: string;
  readonly messageBody: string;
  readonly isInboundReply?: boolean;
  readonly preferredRoles?: readonly DispatchRole[];
}

export interface CampaignDispatchOutcome {
  readonly dispatched: boolean;
  readonly reason: string;
  readonly phoneDigits?: string;
}

export class CampaignFleetDispatcherService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly sendViaWorker: (phoneDigits: string, to: string, body: string) => Promise<void>
  ) {}

  /** Builds live O(1) DispatchCandidateSim Map from Prisma excluding ghost rows */
  private async loadFleetCandidateMap(): Promise<Map<string, DispatchCandidateSim>> {
    const rows = await this.prisma.whatsAppFleetSim.findMany();
    const map = new Map<string, DispatchCandidateSim>();

    for (const r of rows) {
      if (r.phoneDigits.includes('00000') || r.phoneE164.endsWith('00000')) continue;
      const isReady = r.status === 'READY';
      map.set(r.phoneDigits, {
        phoneDigits: r.phoneDigits,
        phoneNumber: r.phoneE164,
        role: (r.role as DispatchRole) || 'AGENT',
        status: r.status,
        deviceLinked: isReady,
        threeWayVerified: isReady,
        healthScore: isReady ? 100 : 75,
        dailySentCount: r.sentToday,
        dailyQuotaLimit: r.dailyQuota,
        cooldownUntil: null,
        lastDispatchedAt: r.updatedAt.toISOString(),
      });
    }
    return map;
  }

  /** Dispatches a single campaign message for Yamina (DH2) or Dina (The Valley) */
  public async dispatchCampaignMessage(
    job: OutboundCampaignJob
  ): Promise<CampaignDispatchOutcome> {
    const fleetMap = await this.loadFleetCandidateMap();
    const selection = selectHealthyDispatchSim(fleetMap, {
      now: new Date(),
      bypassCurfewForInboundReply: Boolean(job.isInboundReply),
      preferredRoles: job.preferredRoles,
    });

    if (!selection.allowed || !selection.selectedSim) {
      return {
        dispatched: false,
        reason: `[${job.managerId}] Deferred: ${selection.reason}`,
      };
    }

    const chosen = selection.selectedSim;
    await this.sendViaWorker(chosen.phoneDigits, job.recipientPhone, job.messageBody);

    return {
      dispatched: true,
      reason: `[${job.managerId}] Sent via ${chosen.phoneDigits} (${chosen.role})`,
      phoneDigits: chosen.phoneDigits,
    };
  }
}
