/**
 * @file shared/contracts/salesActivity.constants.ts
 * @description Single Source of Truth for White Caves Business Activity Split & Floor 6 Supervisors
 * @compliance AEG-042 (< 350 lines, zero hardcoded values), TURING-ECOSYSTEM-SYNC-016
 */

import type {
  BusinessActivity,
  FloorSupervisorBinding,
  SalesBusinessActivity,
} from './salesActivity.types';

export const FLOOR_6_SUPERVISORS: Readonly<Record<BusinessActivity, FloorSupervisorBinding>> = {
  LEASING: {
    activity: 'LEASING',
    supervisorName: 'Daisy',
    supervisorCode: 'SUP-LS-06',
    actorId: 'EMP-DAISY',
    floor: 6,
    deptCode: 'DEPT-05',
    divisionCode: 'MGR-05-2',
    registrationTrack: 'EJARI_TENANCY',
    requiresTrusteeGate: false,
  },
  OFF_PLAN_PRIMARY: {
    activity: 'OFF_PLAN_PRIMARY',
    supervisorName: 'Claire Sinclair',
    supervisorCode: 'SUP-OP-06',
    actorId: 'EMP-CLAIRE',
    floor: 6,
    deptCode: 'DEPT-05',
    divisionCode: 'MGR-05-1',
    registrationTrack: 'DEVELOPER_SPA_OQOOD',
    requiresTrusteeGate: false,
  },
  SECONDARY_RESALE: {
    activity: 'SECONDARY_RESALE',
    supervisorName: 'Victoria Sterling',
    supervisorCode: 'SUP-SM-06',
    actorId: 'EMP-VICTORIA',
    floor: 6,
    deptCode: 'DEPT-05',
    divisionCode: 'MGR-05-3',
    registrationTrack: 'DLD_TRUSTEE_TRANSFER',
    requiresTrusteeGate: true,
  },
} as const;

export const BUSINESS_ACTIVITY_LABELS: Readonly<Record<BusinessActivity, string>> = {
  LEASING: 'Residential & Commercial Leasing (Ejari)',
  OFF_PLAN_PRIMARY: 'Buying & Selling — Off-Plan Primary (Developer SPA & Oqood)',
  SECONDARY_RESALE: 'Buying & Selling — Secondary Resale (DLD Trustee Transfer)',
} as const;

export const BUSINESS_ACTIVITY_DESCRIPTIONS: Readonly<Record<BusinessActivity, string>> = {
  LEASING: 'Tenancy contracts, PDC cheques, and DLD Ejari registration supervised by Daisy.',
  OFF_PLAN_PRIMARY: 'Direct developer SPA & Oqood registration supervised by Claire Sinclair (Trustee gate bypassed).',
  SECONDARY_RESALE: 'RERA Forms A/B/F, Developer NOC, and 1–9 DLD Registration Trustee transfer supervised by Victoria Sterling.',
} as const;

export const BUSINESS_ACTIVITY_ALIASES: Readonly<Record<string, BusinessActivity>> = {
  LEASING: 'LEASING',
  LEASE: 'LEASING',
  RENT: 'LEASING',
  BUY_SELL_OFF_PLAN: 'OFF_PLAN_PRIMARY',
  OFF_PLAN: 'OFF_PLAN_PRIMARY',
  OFF_PLAN_PRIMARY: 'OFF_PLAN_PRIMARY',
  OFF_PLAN_SALE: 'OFF_PLAN_PRIMARY',
  BUY_SELL_SECONDARY: 'SECONDARY_RESALE',
  SECONDARY: 'SECONDARY_RESALE',
  SECONDARY_RESALE: 'SECONDARY_RESALE',
  SECONDARY_SALE: 'SECONDARY_RESALE',
  RESALE: 'SECONDARY_RESALE',
} as const;

export function normalizeBusinessActivity(raw?: string | null): BusinessActivity | null {
  if (!raw) return null;
  const normalizedKey = raw
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
  return BUSINESS_ACTIVITY_ALIASES[normalizedKey] ?? null;
}

export function normalizeSalesBusinessActivity(raw?: string | null): SalesBusinessActivity | null {
  const activity = normalizeBusinessActivity(raw);
  if (activity === 'OFF_PLAN_PRIMARY' || activity === 'SECONDARY_RESALE') {
    return activity;
  }
  return null;
}

export function getFloorSupervisorForActivity(activity: BusinessActivity): FloorSupervisorBinding {
  return FLOOR_6_SUPERVISORS[activity];
}
