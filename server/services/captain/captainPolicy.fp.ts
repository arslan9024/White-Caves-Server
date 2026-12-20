/**
 * AEGIS V6.0 — Captain Policy & Pure DTO Mappers
 * Pure functional helpers extracted from CaptainService (AEG-042 / AEG-046).
 */

import {
  CaptainLeadAvailability,
  computeCaptainPromotionProgress,
} from './captainFiveKey.fp.js';

export const AVAILABILITY_TO_AKOYA_STATUS: Record<CaptainLeadAvailability, number> = {
  AVAILABLE_FOR_RENT: 1,
  AVAILABLE_FOR_SALE: 5,
  BOTH: 6,
  VACANT: 6,
  AVAILABLE_IN_FUTURE: 2,
  NOT_AVAILABLE: 4,
};

export interface AvailabilityDetailsInput {
  askingRentAed?: number;
  chequeTerms?: string;
  askingSalePriceAed?: number;
  notes?: string;
}

export interface CaptainProfilePatch {
  name?: string;
  whatsappContact?: string;
  bio?: string;
  activeClusters?: string[];
}

export interface CaptainUserSnapshot {
  id: string;
  name: string | null;
  email: string;
  phone: string | null;
  role: string;
  dashboardPreference: { layout: string | null } | null;
}

export interface CaptainTaskItem {
  id: string;
  name: string;
  status: string;
  community: string | null;
  dealType: string | null;
  updatedAt: Date;
}

export function resolveAkoyaStatusCode(availability: CaptainLeadAvailability): number {
  return AVAILABILITY_TO_AKOYA_STATUS[availability];
}

export function buildAvailabilityNotes(details?: AvailabilityDetailsInput): string | undefined {
  if (!details) return undefined;
  const noteParts: string[] = [];
  if (details.askingRentAed) noteParts.push(`Rent: AED ${details.askingRentAed.toLocaleString()}/yr`);
  if (details.chequeTerms) noteParts.push(`Cheques: ${details.chequeTerms}`);
  if (details.askingSalePriceAed) noteParts.push(`Sale: AED ${details.askingSalePriceAed.toLocaleString()}`);
  if (details.notes) noteParts.push(details.notes);
  return noteParts.length > 0 ? noteParts.join(' | ') : undefined;
}

export function parseDashboardLayout(rawLayout?: string | null): Record<string, unknown> {
  if (!rawLayout) return {};
  try {
    return JSON.parse(rawLayout) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function buildUpdatedLayoutJson(
  currentLayout: Record<string, unknown>,
  patch: Pick<CaptainProfilePatch, 'bio' | 'activeClusters'>,
): string {
  return JSON.stringify({
    ...currentLayout,
    bio: patch.bio ?? currentLayout.bio,
    activeClusters: patch.activeClusters ?? currentLayout.activeClusters,
  });
}

export function buildCaptainDashboardResponse(
  userId: string,
  user: CaptainUserSnapshot | null,
  tasks: CaptainTaskItem[],
) {
  const layout = parseDashboardLayout(user?.dashboardPreference?.layout);
  const squadCount = Number(layout.squadCount ?? 0);
  const monthlyCommissionAed = Number(layout.monthlyCommissionAed ?? 0);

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
      monthlyWarmLeads: Number(layout.monthlyWarmLeads ?? 0),
      annualWarmLeads: Number(layout.annualWarmLeads ?? 0),
      monthlyUnlocks: Number(layout.monthlyUnlocks ?? 0),
      annualUnlocks: Number(layout.annualUnlocks ?? 0),
    },
    tasks,
  };
}
