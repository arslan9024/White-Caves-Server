/**
 * AEGIS V6.0 — Captain Workspace & 5-Key Inventory Unlocker Service
 * Adheres strictly to AEG-042 (< 350 lines) and AEG-043-P (Fail-Closed Privacy).
 */

import type { PrismaClient } from '@prisma/client';
import { aiSaritaSheetsService, AKOYA_PMS_SHEET_ID } from '../google/aiSaritaSheetsService.js';
import {
  CaptainLeadAvailability,
  computeCaptainPromotionProgress,
  evaluateFiveKeyMatch,
  FiveKeyInput,
  resolveDealRouting,
} from './captainFiveKey.fp.js';

const VERIFY_RATE_LIMIT_MAX = 10;
const VERIFY_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

interface RateLimitBucket {
  count: number;
  resetAtMs: number;
}

const verifyRateLimitMap = new Map<string, RateLimitBucket>();

export function checkCaptainVerifyRateLimit(key: string, nowMs = Date.now()): boolean {
  const bucket = verifyRateLimitMap.get(key);
  if (!bucket || nowMs >= bucket.resetAtMs) {
    verifyRateLimitMap.set(key, { count: 1, resetAtMs: nowMs + VERIFY_RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (bucket.count >= VERIFY_RATE_LIMIT_MAX) {
    return false;
  }
  bucket.count += 1;
  return true;
}

const AVAILABILITY_TO_AKOYA_STATUS: Record<CaptainLeadAvailability, number> = {
  AVAILABLE_FOR_RENT: 1,
  AVAILABLE_FOR_SALE: 5,
  BOTH: 6,
  VACANT: 6,
  AVAILABLE_IN_FUTURE: 2,
  NOT_AVAILABLE: 4,
};

export class CaptainService {
  constructor(private readonly prisma: PrismaClient) {}

  async verifyAndUnlock(userId: string, ip: string, input: FiveKeyInput) {
    const rateKey = `${userId}:${ip}`;
    if (!checkCaptainVerifyRateLimit(rateKey)) {
      return {
        status: 429,
        body: {
          verified: false,
          error: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many verification attempts. Please wait 15 minutes.',
        },
      };
    }

    const candidates = await this.prisma.property.findMany({
      where: {
        OR: [
          { dewaPremiseNo: { not: null } },
          { dewaPremiseNumber: { not: null } },
        ],
      },
      take: 250,
      select: {
        id: true,
        dewaPremiseNo: true,
        dewaPremiseNumber: true,
        unitDoorNotation: true,
        pNumber: true,
        clusterName: true,
        buildingName: true,
        municipalityNo: true,
        registrationNo: true,
        legacyRawMeta: true,
        leads: { select: { id: true, status: true, phone: true }, take: 1 },
      },
    });

    for (const prop of candidates) {
      const meta = (prop.legacyRawMeta ?? {}) as Record<string, unknown>;
      const match = evaluateFiveKeyMatch(input, {
        id: prop.id,
        dewaPremiseNo: prop.dewaPremiseNo ?? prop.dewaPremiseNumber,
        unitNumber: prop.unitDoorNotation ?? prop.pNumber ?? String(meta.unitNumber ?? ''),
        clusterName: prop.clusterName ?? prop.buildingName ?? null,
        clusterNumber: String(meta.clusterNumber ?? ''),
        municipalityNo: prop.municipalityNo,
        registrationNo: prop.registrationNo,
        ownerMobile: (prop.leads[0]?.phone ?? String(meta.ownerMobile ?? '')) || null,
        occupancyStatus: String(meta.occupancyStatus ?? 'VACANT'),
      });

      if (match.verified && match.payload) {
        // Transition linked ICE_COLD lead -> COLD and assign to Captain
        await this.prisma.lead.updateMany({
          where: { propertyId: prop.id, status: 'ICE_COLD' },
          data: { status: 'COLD', scoreTier: 'cold', assignedToId: userId },
        });
        await this.prisma.lead.updateMany({
          where: { propertyId: prop.id, status: { not: 'ICE_COLD' } },
          data: { assignedToId: userId },
        });

        // Immutable audit entry
        await this.prisma.activity.create({
          data: {
            type: 'CAPTAIN_FIVE_KEY_UNLOCK',
            action: 'CAPTAIN_FIVE_KEY_UNLOCK',
            description: `5-Key Unlock (${match.payload.clusterName ?? 'DH2'} ${match.payload.unitNumber ?? ''}): Awarded ${match.payload.xpAwarded} XP.`,
            userId,
            metadata: {
              propertyId: prop.id,
              xpAwarded: match.payload.xpAwarded,
              verifiedAtIso: new Date().toISOString(),
            },
          },
        });

        // Increment Owner Mobile Fetch (5-Key Unlock) KPI counters
        const unlockUser = await this.prisma.user.findUnique({
          where: { id: userId },
          select: { dashboardPreference: { select: { layout: true } } },
        });
        const unlockLayout = JSON.parse(unlockUser?.dashboardPreference?.layout || '{}') as Record<string, unknown>;
        const monthlyUnlocks = Number(unlockLayout.monthlyUnlocks ?? 0) + 1;
        const annualUnlocks = Number(unlockLayout.annualUnlocks ?? 0) + 1;
        await this.prisma.userDashboardPreference.upsert({
          where: { userId },
          update: {
            layout: JSON.stringify({ ...unlockLayout, monthlyUnlocks, annualUnlocks }),
          },
          create: {
            userId,
            role: 'ACTING_CAPTAIN',
            widgets: '[]',
            layout: JSON.stringify({ monthlyUnlocks, annualUnlocks }),
          },
        });

        return { status: 200, body: match };
      }
    }

    // AEG-043-P: Never leak which specific field mismatched or expose any owner data
    return {
      status: 400,
      body: {
        verified: false,
        error: 'FIVE_KEY_VERIFICATION_FAILED',
        message: 'Verification failed. Please ensure all 5 property keys match.',
        payload: null,
      },
    };
  }

  async updateLeadAvailability(
    userId: string,
    leadId: string,
    availability: CaptainLeadAvailability,
    details?: {
      askingRentAed?: number;
      chequeTerms?: string;
      askingSalePriceAed?: number;
      notes?: string;
    },
  ) {
    const routing = resolveDealRouting(availability);
    const noteParts: string[] = [];
    if (details?.askingRentAed) noteParts.push(`Rent: AED ${details.askingRentAed.toLocaleString()}/yr`);
    if (details?.chequeTerms) noteParts.push(`Cheques: ${details.chequeTerms}`);
    if (details?.askingSalePriceAed) noteParts.push(`Sale: AED ${details.askingSalePriceAed.toLocaleString()}`);
    if (details?.notes) noteParts.push(details.notes);
    const combinedNotes = noteParts.length > 0 ? noteParts.join(' | ') : undefined;

    const updatedLead = await this.prisma.lead.update({
      where: { id: leadId },
      data: {
        status: routing.nextTemperature,
        scoreTier: routing.nextTemperature === 'WARM' ? 'warm' : 'cold',
        dealType: routing.dealType ?? undefined,
        assignedAgent: routing.supervisorCode ?? undefined,
        ...(combinedNotes ? { notes: combinedNotes } : {}),
      },
      select: {
        id: true,
        status: true,
        scoreTier: true,
        dealType: true,
        assignedAgent: true,
        notes: true,
        propertyId: true,
        property: { select: { id: true, pNumber: true, legacyRawMeta: true } },
      },
    });

    const akoyaStatusCode = AVAILABILITY_TO_AKOYA_STATUS[availability];
    let akoyaSynced = false;
    if (updatedLead.propertyId) {
      await this.prisma.property.update({
        where: { id: updatedLead.propertyId },
        data: { statusCode: akoyaStatusCode },
      });

      const pNumber = updatedLead.property?.pNumber;
      if (pNumber) {
        try {
          const meta = (updatedLead.property?.legacyRawMeta ?? {}) as Record<string, unknown>;
          let rowIndex = typeof meta.sheetRowIndex === 'number' ? meta.sheetRowIndex : null;
          if (!rowIndex) {
            const colA = await aiSaritaSheetsService.getRange(AKOYA_PMS_SHEET_ID, 'DB_Properties!A1:A15000');
            const idx = colA.values.findIndex((r) => String(r[0] ?? '').trim() === pNumber);
            if (idx > 0) rowIndex = idx + 1;
          }
          if (rowIndex) {
            await aiSaritaSheetsService.updateRange(
              AKOYA_PMS_SHEET_ID,
              `DB_Properties!E${rowIndex}`,
              [[akoyaStatusCode]],
            );
            akoyaSynced = true;
          }
        } catch (err) {
          console.warn('[CaptainService] Akoya PMS PropertyStatus write-back failed:', err);
        }
      }
    }

    if (routing.incrementWarmKpi) {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { dashboardPreference: { select: { id: true, layout: true } } },
      });
      const currentLayout = JSON.parse(user?.dashboardPreference?.layout || '{}') as Record<string, unknown>;
      const monthlyWarmLeads = Number(currentLayout.monthlyWarmLeads ?? 0) + 1;
      const annualWarmLeads = Number(currentLayout.annualWarmLeads ?? 0) + 1;

      await this.prisma.userDashboardPreference.upsert({
        where: { userId },
        update: {
          layout: JSON.stringify({ ...currentLayout, monthlyWarmLeads, annualWarmLeads }),
        },
        create: {
          userId,
          role: 'ACTING_CAPTAIN',
          widgets: '[]',
          layout: JSON.stringify({ monthlyWarmLeads, annualWarmLeads }),
        },
      });
    }

    return {
      lead: updatedLead,
      routing,
      akoyaStatusCode,
      akoyaSynced,
    };
  }

  async getDashboard(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        dashboardPreference: { select: { layout: true } },
      },
    });

    const layout = JSON.parse(user?.dashboardPreference?.layout || '{}') as Record<string, unknown>;
    const squadCount = Number(layout.squadCount ?? 0);
    const monthlyCommissionAed = Number(layout.monthlyCommissionAed ?? 0);
    const monthlyWarmLeads = Number(layout.monthlyWarmLeads ?? 0);
    const annualWarmLeads = Number(layout.annualWarmLeads ?? 0);
    const monthlyUnlocks = Number(layout.monthlyUnlocks ?? 0);
    const annualUnlocks = Number(layout.annualUnlocks ?? 0);

    const tasks = await this.prisma.lead.findMany({
      where: {
        community: 'DAMAC_HILLS_2',
        status: { in: ['ICE_COLD', 'COLD'] },
      },
      take: 15,
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        name: true,
        status: true,
        community: true,
        dealType: true,
        updatedAt: true,
      },
    });

    return {
      captain: {
        id: user?.id ?? userId,
        name: user?.name ?? 'Mr. Jerry',
        email: user?.email ?? '',
        whatsappContact: user?.phone ?? '',
        role: user?.role ?? 'ACTING_CAPTAIN',
        bio: String(layout.bio ?? 'DAMAC Hills 2 Leasing, Sales & Acting Squad Captain'),
        activeClusters: Array.isArray(layout.activeClusters) ? layout.activeClusters : ['Vardon', 'Amazonia', 'Claret'],
        dualRoleTitles: ['Leasing Agent', 'Sales Agent', 'Acting Team Leader'],
        escalationSupervisors: {
          inventory: { name: 'Mary', floor: 7, code: 'SUP-INV-07' },
          leasing: { name: 'Daisy', floor: 6, code: 'SUP-LS-06', amgrCode: 'AMGR-LS' },
          offPlanSales: { name: 'Claire Sinclair', floor: 6, code: 'SUP-OP-06' },
          secondarySales: { name: 'Victoria Sterling', floor: 6, code: 'SUP-SM-06' },
        },
      },
      progress: computeCaptainPromotionProgress(squadCount, monthlyCommissionAed),
      kpis: {
        monthlyWarmLeads,
        annualWarmLeads,
        monthlyUnlocks,
        annualUnlocks,
      },
      tasks,
    };
  }

  async updateProfile(
    userId: string,
    patch: { name?: string; whatsappContact?: string; bio?: string; activeClusters?: string[] },
  ) {
    if (patch.name || patch.whatsappContact) {
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          name: patch.name ?? undefined,
          phone: patch.whatsappContact ?? undefined,
        },
      });
    }

    const pref = await this.prisma.userDashboardPreference.findUnique({
      where: { userId },
      select: { layout: true },
    });
    const currentLayout = JSON.parse(pref?.layout || '{}') as Record<string, unknown>;

    await this.prisma.userDashboardPreference.upsert({
      where: { userId },
      update: {
        layout: JSON.stringify({
          ...currentLayout,
          bio: patch.bio ?? currentLayout.bio,
          activeClusters: patch.activeClusters ?? currentLayout.activeClusters,
        }),
      },
      create: {
        userId,
        role: 'ACTING_CAPTAIN',
        widgets: '[]',
        layout: JSON.stringify({
          bio: patch.bio ?? '',
          activeClusters: patch.activeClusters ?? ['Vardon', 'Amazonia', 'Claret'],
        }),
      },
    });

    return this.getDashboard(userId);
  }
}
