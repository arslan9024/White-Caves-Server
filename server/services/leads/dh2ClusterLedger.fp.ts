// server/services/leads/dh2ClusterLedger.fp.ts (< 350 lines | AEG-042, AEG-043-P & AEG-046)

export type Dh2ClusterSlug =
  | 'vardon'
  | 'victoria'
  | 'primrose'
  | 'centaury'
  | 'janusia'
  | 'mimosa'
  | 'aquilegia'
  | 'claret'
  | 'coursetia'
  | 'juniper'
  | 'odora'
  | 'pacifica'
  | 'sycamore'
  | 'zinnia'
  | 'other_dh2';

export type ContactRole = 'LANDLORD' | 'EXTERNAL_AGENT' | 'TENANT' | 'BUYER';
export type FleetHistoryStatus = 'NEVER_CONTACTED' | 'PREVIOUSLY_CONTACTED';
export type PropertyAvailabilityStatus =
  | 'UNKNOWN'
  | 'AVAILABLE_RENT'
  | 'AVAILABLE_SALE'
  | 'RENTED'
  | 'SOLD_EXTERNAL';

export interface OwnerContactNode {
  readonly phoneE164: string;
  readonly fullName: string;
  readonly role: ContactRole;
  readonly inGoogleSheet: boolean;
  readonly inGoogleContacts: boolean;
  readonly whatsappRegistered: boolean;
  readonly fleetHistory: FleetHistoryStatus;
  readonly onPrimaryMaster: boolean;
  readonly unitIds: readonly string[];
}

export interface PropertyUnitNode {
  readonly unitId: string;
  readonly cluster: Dh2ClusterSlug;
  readonly clusterDisplay: string;
  readonly ownerPhoneE164: string;
  readonly status: PropertyAvailabilityStatus;
  readonly lastVerifiedAtIso: string;
}

export interface Dh2GraphSyncPlan {
  readonly owners: readonly OwnerContactNode[];
  readonly units: readonly PropertyUnitNode[];
  readonly excludedNonLandlords: readonly OwnerContactNode[];
}

const KNOWN_CLUSTERS: readonly Dh2ClusterSlug[] = [
  'vardon',
  'victoria',
  'primrose',
  'centaury',
  'janusia',
  'mimosa',
  'aquilegia',
  'claret',
  'coursetia',
  'juniper',
  'odora',
  'pacifica',
  'sycamore',
  'zinnia',
];

export function normalizeDh2ClusterName(rawCluster: string): Dh2ClusterSlug {
  const cleaned = rawCluster.trim().toLowerCase();
  const match = KNOWN_CLUSTERS.find(c => cleaned.includes(c));
  return match ?? 'other_dh2';
}

export function normalizeE164Phone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('971')) return `+${digits}`;
  if (digits.startsWith('05')) return `+971${digits.slice(1)}`;
  if (digits.startsWith('5') && digits.length === 9) return `+971${digits}`;
  return `+${digits}`;
}

export function mergeOwnerAndUnitsGraph(
  sheetRows: readonly Record<string, string>[],
  contactRows: readonly Record<string, string>[],
  existingFleetJids: ReadonlySet<string>,
  nowIso: string = new Date(0).toISOString(),
): Dh2GraphSyncPlan {
  const contactByPhone = new Map<string, Record<string, string>>();
  for (const row of contactRows) {
    const phone = normalizeE164Phone(row.phone || row.mobile || '');
    if (phone) contactByPhone.set(phone, row);
  }

  const ownerMap = new Map<string, OwnerContactNode>();
  const units: PropertyUnitNode[] = [];

  for (let i = 0; i < sheetRows.length; i += 1) {
    const row = sheetRows[i];
    const phone = normalizeE164Phone(row.phone || row.ownerPhone || '');
    if (!phone) continue;

    const contact = contactByPhone.get(phone);
    const rawRole = (contact?.role || row.role || 'LANDLORD').toUpperCase();
    const role: ContactRole =
      rawRole === 'EXTERNAL_AGENT' || rawRole === 'TENANT' || rawRole === 'BUYER'
        ? rawRole
        : 'LANDLORD';

    const cluster = normalizeDh2ClusterName(row.cluster || row.clusterName || '');
    const unitId = row.unitId || `${cluster}-${phone.slice(-4)}-${i + 1}`;

    units.push({
      unitId,
      cluster,
      clusterDisplay: cluster === 'other_dh2' ? 'DAMAC Hills 2' : cluster[0].toUpperCase() + cluster.slice(1),
      ownerPhoneE164: phone,
      status: 'UNKNOWN',
      lastVerifiedAtIso: nowIso,
    });

    const jid = `${phone.replace('+', '')}@c.us`;
    const prev = ownerMap.get(phone);
    ownerMap.set(phone, {
      phoneE164: phone,
      fullName: row.ownerName || contact?.name || 'DH2 Owner',
      role,
      inGoogleSheet: true,
      inGoogleContacts: Boolean(contact),
      whatsappRegistered: prev?.whatsappRegistered ?? false,
      fleetHistory: existingFleetJids.has(jid) ? 'PREVIOUSLY_CONTACTED' : 'NEVER_CONTACTED',
      onPrimaryMaster: prev?.onPrimaryMaster ?? false,
      unitIds: prev ? [...prev.unitIds, unitId] : [unitId],
    });
  }

  const allOwners = Array.from(ownerMap.values());
  return {
    owners: allOwners.filter(o => o.role === 'LANDLORD'),
    units,
    excludedNonLandlords: allOwners.filter(o => o.role !== 'LANDLORD'),
  };
}

export function derivePropertyStatusFromReply(replyText: string): {
  readonly statusUpdate?: PropertyAvailabilityStatus;
  readonly nextFollowUpDays?: number;
  readonly promoteToWarm: boolean;
} {
  const lower = replyText.toLowerCase();
  if (/\b(available|for rent|to rent|for sale|to sell|vacant)\b/.test(lower)) {
    const isSale = /\b(sale|sell|buy)\b/.test(lower);
    return {
      statusUpdate: isSale ? 'AVAILABLE_SALE' : 'AVAILABLE_RENT',
      promoteToWarm: true,
    };
  }
  if (/\b(rented|occupied|tenant|leased)\b/.test(lower)) {
    return {
      statusUpdate: 'RENTED',
      nextFollowUpDays: 90,
      promoteToWarm: false,
    };
  }
  if (/\b(sold|already sold)\b/.test(lower)) {
    return {
      statusUpdate: 'SOLD_EXTERNAL',
      promoteToWarm: false,
    };
  }
  return { promoteToWarm: false };
}
