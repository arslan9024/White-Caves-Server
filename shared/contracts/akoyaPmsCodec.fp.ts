/**
 * Akoya PMS Normalized Numeric-Code Storage Codec (AEG-043)
 * Pure Functional Programming (FP) module — zero side effects, O(1) dictionary lookups.
 * Rule AEG-043-P: Public DTO hydration strictly strips private unit/plot/DEWA/owner fields.
 */

export interface CodeEntry<T extends Record<string, unknown> = Record<string, unknown>> {
  readonly code: number;
  readonly label: string;
  readonly slug: string;
  readonly meta?: T;
}

export const PROPERTY_STATUS_CODES: Readonly<Record<number, CodeEntry>> = {
  0: { code: 0, label: 'UNMAPPED_REVIEW_REQUIRED', slug: 'unmapped' },
  1: { code: 1, label: 'Available for Rent', slug: 'available-for-rent' },
  2: { code: 2, label: 'Looks Vacant', slug: 'looks-vacant' },
  3: { code: 3, label: 'Occupied by owner', slug: 'occupied-by-owner' },
  4: { code: 4, label: 'Rented', slug: 'rented' },
  5: { code: 5, label: 'Sale as VOT', slug: 'sale-as-vot' },
  6: { code: 6, label: 'Vacant', slug: 'vacant' },
  7: { code: 7, label: 'Selling as Rented', slug: 'selling-as-rented' },
} as const;

export const PROJECT_D2_CODES: Readonly<Record<number, CodeEntry>> = {
  0: { code: 0, label: 'UNMAPPED_REVIEW_REQUIRED', slug: 'unmapped' },
  101: { code: 101, label: 'Albizia', slug: 'albizia' },
  102: { code: 102, label: 'Amargo', slug: 'amargo' },
  103: { code: 103, label: 'Amazonia', slug: 'amazonia' },
  104: { code: 104, label: 'Aster', slug: 'aster' },
  105: { code: 105, label: 'Avencia', slug: 'avencia' },
  106: { code: 106, label: 'Basswood', slug: 'basswood' },
  107: { code: 107, label: 'Camelia', slug: 'camelia' },
  108: { code: 108, label: 'Claret', slug: 'claret' },
  109: { code: 109, label: 'Coursetia', slug: 'coursetia' },
  110: { code: 110, label: 'Juniper', slug: 'juniper' },
  111: { code: 111, label: 'Mimosa', slug: 'mimosa' },
  112: { code: 112, label: 'Mulberry', slug: 'mulberry' },
  113: { code: 113, label: 'Odora', slug: 'odora' },
  114: { code: 114, label: 'Pacifica', slug: 'pacifica' },
  115: { code: 115, label: 'Primrose', slug: 'primrose' },
  116: { code: 116, label: 'Sanctuary', slug: 'sanctuary' },
  117: { code: 117, label: 'Sycamore', slug: 'sycamore' },
  118: { code: 118, label: 'Trixis', slug: 'trixis' },
  119: { code: 119, label: 'Vardon', slug: 'vardon' },
  120: { code: 120, label: 'Victoria', slug: 'victoria' },
  121: { code: 121, label: 'Zinnia', slug: 'zinnia' },
} as const;

export interface LayoutMeta extends Record<string, unknown> {
  readonly bedrooms: number;
  readonly propertyType: 'APARTMENT' | 'TOWNHOUSE' | 'VILLA' | 'UNKNOWN';
}

export const LAYOUT_CODES: Readonly<Record<number, CodeEntry<LayoutMeta>>> = {
  0: { code: 0, label: 'UNMAPPED_REVIEW_REQUIRED', slug: 'unmapped', meta: { bedrooms: 0, propertyType: 'UNKNOWN' } },
  1: { code: 1, label: 'STUDIO', slug: 'studio', meta: { bedrooms: 0, propertyType: 'APARTMENT' } },
  2: { code: 2, label: '1BR', slug: '1br', meta: { bedrooms: 1, propertyType: 'APARTMENT' } },
  3: { code: 3, label: '2BR', slug: '2br', meta: { bedrooms: 2, propertyType: 'APARTMENT' } },
  4: { code: 4, label: 'R2-M', slug: 'r2-m', meta: { bedrooms: 3, propertyType: 'TOWNHOUSE' } },
  5: { code: 5, label: 'R2-E', slug: 'r2-e', meta: { bedrooms: 3, propertyType: 'TOWNHOUSE' } },
  6: { code: 6, label: 'R2-EE', slug: 'r2-ee', meta: { bedrooms: 4, propertyType: 'TOWNHOUSE' } },
  7: { code: 7, label: 'RR-M', slug: 'rr-m', meta: { bedrooms: 3, propertyType: 'TOWNHOUSE' } },
  8: { code: 8, label: 'RR-EM', slug: 'rr-em', meta: { bedrooms: 4, propertyType: 'TOWNHOUSE' } },
  9: { code: 9, label: 'V-2', slug: 'v-2', meta: { bedrooms: 3, propertyType: 'VILLA' } },
  10: { code: 10, label: 'V-3', slug: 'v-3', meta: { bedrooms: 4, propertyType: 'VILLA' } },
} as const;

export const VIEW_CODES: Readonly<Record<number, CodeEntry>> = {
  0: { code: 0, label: 'UNMAPPED_REVIEW_REQUIRED', slug: 'unmapped' },
  1: { code: 1, label: 'Community View', slug: 'community-view' },
  2: { code: 2, label: 'Park View', slug: 'park-view' },
  3: { code: 3, label: 'Pool View', slug: 'pool-view' },
  4: { code: 4, label: 'Lake / Water View', slug: 'lake-view' },
  5: { code: 5, label: 'Golf Course View', slug: 'golf-view' },
  6: { code: 6, label: 'Single Row', slug: 'single-row' },
  7: { code: 7, label: 'Back to Back', slug: 'back-to-back' },
  8: { code: 8, label: 'Corner Unit', slug: 'corner-unit' },
} as const;

export const RESPONSE_STATUS_CODES: Readonly<Record<number, CodeEntry>> = {
  0: { code: 0, label: 'Not Contacted', slug: 'not-contacted' },
  1: { code: 1, label: 'Interested', slug: 'interested' },
  2: { code: 2, label: 'Follow Up', slug: 'follow-up' },
  3: { code: 3, label: 'No Answer', slug: 'no-answer' },
  4: { code: 4, label: 'Not Interested', slug: 'not-interested' },
  5: { code: 5, label: 'Wrong Number', slug: 'wrong-number' },
  6: { code: 6, label: 'DNC (Do Not Call)', slug: 'dnc' },
} as const;

function buildLookupIndex<T extends Record<string, unknown>>(
  dict: Readonly<Record<number, CodeEntry<T>>>
): ReadonlyMap<string, number> {
  const map = new Map<string, number>();
  for (const entry of Object.values(dict)) {
    if (entry.code === 0) continue;
    map.set(entry.label.toLowerCase(), entry.code);
    map.set(entry.slug.toLowerCase(), entry.code);
  }
  return map;
}

const STATUS_INDEX = buildLookupIndex(PROPERTY_STATUS_CODES);
const PROJECT_INDEX = buildLookupIndex(PROJECT_D2_CODES);
const LAYOUT_INDEX = buildLookupIndex(LAYOUT_CODES);
const VIEW_INDEX = buildLookupIndex(VIEW_CODES);
const RESPONSE_INDEX = buildLookupIndex(RESPONSE_STATUS_CODES);

function encodeFromIndex(
  raw: string | number | null | undefined,
  index: ReadonlyMap<string, number>,
  dict: Readonly<Record<number, CodeEntry>>
): number {
  if (typeof raw === 'number' && Number.isInteger(raw) && dict[raw]) return raw;
  if (raw === null || raw === undefined) return 0;
  const normalized = String(raw).trim().toLowerCase();
  if (!normalized) return 0;
  return index.get(normalized) ?? 0;
}

export const encodePropertyStatus = (raw: string | number | null | undefined): number =>
  encodeFromIndex(raw, STATUS_INDEX, PROPERTY_STATUS_CODES);

export const encodeProjectCluster = (raw: string | number | null | undefined): number =>
  encodeFromIndex(raw, PROJECT_INDEX, PROJECT_D2_CODES);

export const encodeLayout = (raw: string | number | null | undefined): number =>
  encodeFromIndex(raw, LAYOUT_INDEX, LAYOUT_CODES);

export const encodeView = (raw: string | number | null | undefined): number =>
  encodeFromIndex(raw, VIEW_INDEX, VIEW_CODES);

export const encodeResponseStatus = (raw: string | number | null | undefined): number =>
  encodeFromIndex(raw, RESPONSE_INDEX, RESPONSE_STATUS_CODES);

/**
 * Normalizes UAE / international phone numbers to E.164 (+971...).
 * Returns null if input has fewer than 7 digits.
 */
export function normalizePhoneE164(raw: string | null | undefined, defaultCountryCode = '971'): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/[^\d+]/g, '');
  if (!digits) return null;
  if (digits.startsWith('+')) {
    return digits.length >= 8 ? digits : null;
  }
  const stripped = digits.replace(/^0+/, '');
  if (stripped.length < 7) return null;
  if (stripped.startsWith(defaultCountryCode) && stripped.length >= 11) {
    return `+${stripped}`;
  }
  return `+${defaultCountryCode}${stripped}`;
}

export interface RawPropertyRecord {
  id: string;
  pNumber?: string | null;
  areaCode?: number | null;
  masterProjectCode?: number | null;
  projectCode?: number | null;
  buildingName?: string | null;
  statusCode?: number | null;
  layoutCode?: number | null;
  viewCode?: number | null;
  floorsCount?: number | null;
  roomsCount?: number | null;
  actualAreaSqFt?: number | null;
  purchasePriceAed?: number | null;
  askingPriceAed?: number | null;
  annualRentAed?: number | null;
  chequesCount?: number | null;
  furnishedCode?: number | null;
  doorNumber?: string | null;
  plotNumber?: string | null;
  sdNumber?: string | null;
  registrationNo?: string | null;
  municipalityNo?: string | null;
  dewaPremiseNo?: string | null;
  dubaiRestOtp?: string | null;
  landlordId?: string | null;
  schemaCodecVersion?: number | null;
}

export interface HydratedCrmProperty extends RawPropertyRecord {
  statusLabel: string;
  projectLabel: string;
  layoutLabel: string;
  viewLabel: string;
  bedrooms: number;
  propertyType: string;
}

export interface HydratedPublicProperty {
  id: string;
  pNumber: string | null;
  projectCode: number;
  projectLabel: string;
  buildingName: string | null;
  statusCode: number;
  statusLabel: string;
  layoutCode: number;
  layoutLabel: string;
  viewCode: number;
  viewLabel: string;
  bedrooms: number;
  propertyType: string;
  actualAreaSqFt: number | null;
  askingPriceAed: number | null;
  annualRentAed: number | null;
  chequesCount: number | null;
  furnishedCode: number;
}

export function hydratePropertyForCrm(record: RawPropertyRecord): HydratedCrmProperty {
  const status = PROPERTY_STATUS_CODES[record.statusCode ?? 0] ?? PROPERTY_STATUS_CODES[0];
  const project = PROJECT_D2_CODES[record.projectCode ?? 0] ?? PROJECT_D2_CODES[0];
  const layout = LAYOUT_CODES[record.layoutCode ?? 0] ?? LAYOUT_CODES[0];
  const view = VIEW_CODES[record.viewCode ?? 0] ?? VIEW_CODES[0];

  return {
    ...record,
    statusLabel: status.label,
    projectLabel: project.label,
    layoutLabel: layout.label,
    viewLabel: view.label,
    bedrooms: layout.meta?.bedrooms ?? record.roomsCount ?? 0,
    propertyType: layout.meta?.propertyType ?? 'UNKNOWN',
  };
}

/**
 * AEG-043-P: Strictly strips doorNumber, plotNumber, sdNumber, registrationNo,
 * municipalityNo, dewaPremiseNo, dubaiRestOtp, and landlordId.
 */
export function hydratePropertyForPublicWeb(record: RawPropertyRecord): HydratedPublicProperty {
  const crm = hydratePropertyForCrm(record);
  return {
    id: crm.id,
    pNumber: crm.pNumber ?? null,
    projectCode: crm.projectCode ?? 0,
    projectLabel: crm.projectLabel,
    buildingName: crm.buildingName ?? null,
    statusCode: crm.statusCode ?? 0,
    statusLabel: crm.statusLabel,
    layoutCode: crm.layoutCode ?? 0,
    layoutLabel: crm.layoutLabel,
    viewCode: crm.viewCode ?? 0,
    viewLabel: crm.viewLabel,
    bedrooms: crm.bedrooms,
    propertyType: crm.propertyType,
    actualAreaSqFt: crm.actualAreaSqFt ?? null,
    askingPriceAed: crm.askingPriceAed ?? null,
    annualRentAed: crm.annualRentAed ?? null,
    chequesCount: crm.chequesCount ?? null,
    furnishedCode: crm.furnishedCode ?? 0,
  };
}
