import { CAPTAIN_DEFAULT_AREA, CAPTAIN_INVENTORY_PURPOSE_MAP } from './captain.constants';
import type {
  CaptainInventoryItem,
  CaptainLeadRecord,
  CaptainLeadStatus,
  CaptainOwnerLookupQuery,
  CaptainOwnerResult,
} from './captain.types';

export function normalizeLookupQuery(raw: Partial<CaptainOwnerLookupQuery>): CaptainOwnerLookupQuery {
  return {
    area: raw.area?.trim() || CAPTAIN_DEFAULT_AREA,
    cluster: raw.cluster?.trim() || undefined,
    unitNumber: raw.unitNumber?.trim() || undefined,
    dewaPremiseNumber: raw.dewaPremiseNumber?.trim() || undefined,
    municipalityNumber: raw.municipalityNumber?.trim() || undefined,
    registrationNumber: raw.registrationNumber?.trim() || undefined,
  };
}

export function projectOwnerResult(row: {
  id: string;
  community?: string | null;
  subCommunity?: string | null;
  clusterName?: string | null;
  unitNumber?: string | null;
  unitDoorNotation?: string | null;
  dewaPremiseNumber?: string | null;
  dewaPremiseNo?: string | null;
  municipalityNumber?: string | null;
  municipalityNo?: string | null;
  registrationNo?: string | null;
  ownerName?: string | null;
  ownerPhone?: string | null;
  ownerEmail?: string | null;
}): CaptainOwnerResult {
  return {
    propertyId: row.id,
    area: row.community ?? CAPTAIN_DEFAULT_AREA,
    cluster: row.subCommunity ?? row.clusterName ?? '',
    unitNumber: row.unitNumber ?? row.unitDoorNotation ?? '',
    dewaPremiseNumber: row.dewaPremiseNumber ?? row.dewaPremiseNo ?? null,
    municipalityNumber: row.municipalityNumber ?? row.municipalityNo ?? null,
    registrationNumber: row.registrationNo ?? null,
    ownerName: row.ownerName ?? 'Verified Owner',
    ownerMobile: row.ownerPhone ?? null,
    ownerEmail: row.ownerEmail ?? null,
  };
}

export function resolveInventoryPurpose(status: CaptainLeadStatus): 'RENT' | 'SALE' | null {
  if (status === 'AVAILABLE_FOR_RENT') return CAPTAIN_INVENTORY_PURPOSE_MAP.AVAILABLE_FOR_RENT;
  if (status === 'AVAILABLE_FOR_SALE') return CAPTAIN_INVENTORY_PURPOSE_MAP.AVAILABLE_FOR_SALE;
  return null;
}

export function buildInventoryItemFromLead(lead: CaptainLeadRecord): CaptainInventoryItem | null {
  const purpose = resolveInventoryPurpose(lead.status);
  if (!purpose) return null;
  return {
    id: `inv-${lead.propertyId}`,
    leadId: lead.id,
    area: lead.area,
    cluster: lead.cluster,
    unitNumber: lead.unitNumber,
    ownerName: lead.ownerName,
    ownerMobile: lead.ownerMobile,
    purpose,
    status: purpose === 'RENT' ? 'AVAILABLE_FOR_RENT' : 'AVAILABLE_FOR_SALE',
    updatedAt: new Date().toISOString(),
  };
}
