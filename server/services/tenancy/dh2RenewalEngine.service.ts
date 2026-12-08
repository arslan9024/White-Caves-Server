/**
 * dh2RenewalEngine.service.ts — OOP Service (AEG-046, AEG-042 < 350 lines)
 *
 * DAMAC Hills 2 (DH2) Tenancy Renewal Campaign Engine (`DH2_TENANCY_RENEWAL`).
 * Reuses `reraRenewalMath.fp.ts` for statutory 90-day / Decree 43 calculations
 * and enforces AEG-043-P area/cluster-only privacy in initial outreach.
 */

import { prisma } from '../../db/prisma.js';
import { calculateNoticeDeadline } from '../compliance/reraRenewalMath.fp.js';

export type Dh2RenewalStage =
  | 'STAGE_1_RERA_100_90_WINDOW'
  | 'STAGE_1_MISSING_EJARI_CHECKIN'
  | 'STAGE_2_DUAL_PARTY_OUTREACH'
  | 'STAGE_3_CONTRACT_AND_PDC'
  | 'STAGE_4_UPCOMING_VACANT_PIVOT';

export interface Dh2RenewalAction {
  leadId: string;
  stage: Dh2RenewalStage;
  assignedAgent: string;
  outreachPreview: string;
}

export class Dh2RenewalEngineService {
  /**
   * Scan past DH2 clients and return actionable renewal stage transitions.
   */
  public async evaluateDh2Renewals(
    asOfDate = new Date()
  ): Promise<Dh2RenewalAction[]> {
    const leads = await prisma.lead.findMany({
      where: {
        community: 'DAMAC_HILLS_2',
        OR: [
          { isPastClient: true },
          { campaignTrack: 'DH2_TENANCY_RENEWAL' },
        ],
      },
      select: {
        id: true,
        name: true,
        leaseEndDate: true,
        lastRentAmount: true,
        status: true,
        assignedAgent: true,
      },
      take: 250,
    });

    const actions: Dh2RenewalAction[] = [];

    for (const lead of leads) {
      if (!lead.leaseEndDate) {
        actions.push({
          leadId: lead.id,
          stage: 'STAGE_1_MISSING_EJARI_CHECKIN',
          assignedAgent: 'LINDA',
          outreachPreview:
            'Hi! Checking in from White Caves regarding your DAMAC Hills 2 residence — could you share your current Ejari expiry date?',
        });
        continue;
      }

      const notice = calculateNoticeDeadline(
        lead.leaseEndDate.toISOString(),
        asOfDate.toISOString()
      );

      // Stage 4: Non-renewal fallback (< 60 days out)
      if (lead.status === 'NON_RENEWAL_DECLINED' && notice.daysUntilDeadline < -30) {
        actions.push({
          leadId: lead.id,
          stage: 'STAGE_4_UPCOMING_VACANT_PIVOT',
          assignedAgent: 'MARY',
          outreachPreview:
            'DH2 unit marked UPCOMING_VACANT for Mary (Inventory) and Nina/Clara (Sales Mesh).',
        });
        continue;
      }

      // Stage 3: Confirmed renewal (60-30 days out -> DLD PDF + PDC Ledger)
      if (
        lead.status === 'RENEWAL_CONFIRMED' &&
        notice.daysUntilDeadline <= -30 &&
        notice.daysUntilDeadline >= -60
      ) {
        actions.push({
          leadId: lead.id,
          stage: 'STAGE_3_CONTRACT_AND_PDC',
          assignedAgent: 'DAISY',
          outreachPreview:
            'Routing confirmed DH2 renewal to DLD PDF Overlay & PDC Ledger.',
        });
        continue;
      }

      // Stage 2: 90-day statutory dual-party outreach
      if (notice.daysUntilDeadline <= 0 && notice.daysUntilDeadline > -30) {
        actions.push({
          leadId: lead.id,
          stage: 'STAGE_2_DUAL_PARTY_OUTREACH',
          assignedAgent: 'LINDA',
          outreachPreview:
            'DAMAC Hills 2 tenancy renewal window is open. Please confirm your renewal intent with Daisy.',
        });
        continue;
      }

      // Stage 1: 100-90 day RERA benchmark alert for Daisy
      if (notice.daysUntilDeadline > 0 && notice.daysUntilDeadline <= 10) {
        actions.push({
          leadId: lead.id,
          stage: 'STAGE_1_RERA_100_90_WINDOW',
          assignedAgent: 'DAISY',
          outreachPreview:
            '100-90 day RERA Rental Index & Decree 43 check due before statutory 90-day notice.',
        });
      }
    }

    return actions;
  }
}
