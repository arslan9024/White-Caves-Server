/**
 * White Caves Real Estate LLC — Akoya PMS (DAMAC Hills 2) Metadata Codec
 * Replaces spreadsheet VLOOKUP/INDEX-MATCH formulas with O(1) typed TypeScript dictionaries.
 * Strictly < 350 lines (AEG-042 compliant).
 */

export type PropertyStatusCode = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type PublicListingVisibility = 'AVAILABLE' | 'HIDDEN';

export interface StatusMetadata {
  readonly code: PropertyStatusCode;
  readonly label: string;
  readonly isRentable: boolean;
  readonly isSellable: boolean;
  readonly publicVisibility: PublicListingVisibility;
}

export interface ClusterMetadata {
  readonly code: number;
  readonly slug: string;
  readonly name: string;
  readonly masterProject: 'DAMAC Hills 2';
}

export interface LayoutMetadata {
  readonly code: string;
  readonly label: string;
  readonly bedrooms: number;
  readonly propertyType: 'TOWNHOUSE' | 'VILLA' | 'APARTMENT';
}

/**
 * Exact PropertyStatus lookup table from Akoya PMS sheet tab `PropertyStatus`
 */
export const PROPERTY_STATUS_DICTIONARY: Record<PropertyStatusCode, StatusMetadata> = {
  1: { code: 1, label: 'Available for Rent', isRentable: true, isSellable: false, publicVisibility: 'AVAILABLE' },
  2: { code: 2, label: 'Looks Vacant', isRentable: false, isSellable: false, publicVisibility: 'HIDDEN' },
  3: { code: 3, label: 'Occupied by owner', isRentable: false, isSellable: false, publicVisibility: 'HIDDEN' },
  4: { code: 4, label: 'Rented', isRentable: false, isSellable: false, publicVisibility: 'HIDDEN' },
  5: { code: 5, label: 'Sale as VOT', isRentable: false, isSellable: true, publicVisibility: 'AVAILABLE' },
  6: { code: 6, label: 'Vacant', isRentable: true, isSellable: true, publicVisibility: 'HIDDEN' },
  7: { code: 7, label: 'Selling as Rented', isRentable: false, isSellable: true, publicVisibility: 'AVAILABLE' },
};

/**
 * Core DAMAC Hills 2 (`ProjectInD2`) cluster dictionary (extendable from CSV/sheet import)
 */
export const DAMAC_HILLS_2_CLUSTERS: Record<number, ClusterMetadata> = {
  101: { code: 101, slug: 'albizia', name: 'Albizia', masterProject: 'DAMAC Hills 2' },
  102: { code: 102, slug: 'acuna', name: 'Acuna', masterProject: 'DAMAC Hills 2' },
  103: { code: 103, slug: 'amaranth', name: 'Amaranth', masterProject: 'DAMAC Hills 2' },
  104: { code: 104, slug: 'aster', name: 'Aster', masterProject: 'DAMAC Hills 2' },
  105: { code: 105, slug: 'basswood', name: 'Basswood', masterProject: 'DAMAC Hills 2' },
  106: { code: 106, slug: 'centaury', name: 'Centaury', masterProject: 'DAMAC Hills 2' },
  107: { code: 107, slug: 'claret', name: 'Claret', masterProject: 'DAMAC Hills 2' },
  108: { code: 108, slug: 'coursetia', name: 'Coursetia', masterProject: 'DAMAC Hills 2' },
  109: { code: 109, slug: 'hawthorn', name: 'Hawthorn', masterProject: 'DAMAC Hills 2' },
  110: { code: 110, slug: 'janusia', name: 'Janusia', masterProject: 'DAMAC Hills 2' },
  111: { code: 111, slug: 'juniper', name: 'Juniper', masterProject: 'DAMAC Hills 2' },
  112: { code: 112, slug: 'mimosa', name: 'Mimosa', masterProject: 'DAMAC Hills 2' },
  113: { code: 113, slug: 'mulberry', name: 'Mulberry', masterProject: 'DAMAC Hills 2' },
  114: { code: 114, slug: 'navitas', name: 'Navitas Hotel & Residences', masterProject: 'DAMAC Hills 2' },
  115: { code: 115, slug: 'odora', name: 'Odora', masterProject: 'DAMAC Hills 2' },
  116: { code: 116, slug: 'pacifica', name: 'Pacifica', masterProject: 'DAMAC Hills 2' },
  117: { code: 117, slug: 'paloverde', name: 'Paloverde', masterProject: 'DAMAC Hills 2' },
  118: { code: 118, slug: 'primrose', name: 'Primrose', masterProject: 'DAMAC Hills 2' },
  119: { code: 119, slug: 'sanctnary', name: 'Sanctnary', masterProject: 'DAMAC Hills 2' },
  120: { code: 120, slug: 'sycamore', name: 'Sycamore', masterProject: 'DAMAC Hills 2' },
  121: { code: 121, slug: 'trixis', name: 'Trixis', masterProject: 'DAMAC Hills 2' },
  122: { code: 122, slug: 'vardon', name: 'Vardon', masterProject: 'DAMAC Hills 2' },
  123: { code: 123, slug: 'victoria', name: 'Victoria', masterProject: 'DAMAC Hills 2' },
  124: { code: 124, slug: 'viridis', name: 'Viridis', masterProject: 'DAMAC Hills 2' },
  125: { code: 125, slug: 'zinnia', name: 'Zinnia', masterProject: 'DAMAC Hills 2' },
  126: { code: 126, slug: 'camelia', name: 'Camelia', masterProject: 'DAMAC Hills 2' },
  127: { code: 127, slug: 'amora', name: 'Amora', masterProject: 'DAMAC Hills 2' },
  128: { code: 128, slug: 'fiora', name: 'Fiora', masterProject: 'DAMAC Hills 2' },
  129: { code: 129, slug: 'aquilegia', name: 'Aquilegia', masterProject: 'DAMAC Hills 2' },
  130: { code: 130, slug: 'amargo', name: 'Amargo', masterProject: 'DAMAC Hills 2' },
};

/**
 * Standard DAMAC Hills 2 layout codes (e.g. R2-M, R2-E, RR-M, RR-EM, V-2, STUDIO)
 */
export const D2_LAYOUT_DICTIONARY: Record<string, LayoutMetadata> = {
  'STUDIO': { code: 'STUDIO', label: 'Studio Apartment', bedrooms: 0, propertyType: 'APARTMENT' },
  '1BR': { code: '1BR', label: '1 Bedroom Apartment', bedrooms: 1, propertyType: 'APARTMENT' },
  '2BR': { code: '2BR', label: '2 Bedroom Apartment', bedrooms: 2, propertyType: 'APARTMENT' },
  'R2-M': { code: 'R2-M', label: '3BR Middle Townhouse (R2-M)', bedrooms: 3, propertyType: 'TOWNHOUSE' },
  'R2-E': { code: 'R2-E', label: '3BR End Townhouse (R2-E)', bedrooms: 3, propertyType: 'TOWNHOUSE' },
  'R2-EE': { code: 'R2-EE', label: '4BR End Townhouse (R2-EE)', bedrooms: 4, propertyType: 'TOWNHOUSE' },
  'RR-M': { code: 'RR-M', label: '3BR Middle Townhouse (RR-M)', bedrooms: 3, propertyType: 'TOWNHOUSE' },
  'RR-EM': { code: 'RR-EM', label: '4BR End Townhouse (RR-EM)', bedrooms: 4, propertyType: 'TOWNHOUSE' },
  'V-2': { code: 'V-2', label: '4BR Independent Villa (V-2)', bedrooms: 4, propertyType: 'VILLA' },
  'V-3': { code: 'V-3', label: '5BR Independent Villa (V-3)', bedrooms: 5, propertyType: 'VILLA' },
};

/**
 * Compact Raw Database Record (mirrors `Data_Base` & `Properties-IDs` compressed row)
 */
export interface CompactAkoyaPropertyRecord {
  pNumber: string;                  // Unique primary key (e.g., "302851" or "D2-1042")
  projectCode: number;              // Maps to DAMAC_HILLS_2_CLUSTERS
  statusCode: PropertyStatusCode;   // Maps to PROPERTY_STATUS_DICTIONARY
  layoutCode: string;               // Maps to D2_LAYOUT_DICTIONARY
  doorNumber: string;               // PRIVATE: never exposed to public DTO
  plotNumber?: string;              // PRIVATE: never exposed to public DTO
  sdNumber?: string;                // PRIVATE: Title Deed / SD reference
  municipalityNo?: string;          // PRIVATE: DM number
  dewaPremiseNo?: string;           // PRIVATE: 9-digit DEWA premise ID
  actualAreaSqFt: number;
  askingRentAed?: number;
  askingPriceAed?: number;
  chequesCount?: number;
  ownerName?: string;
  ownerPhone?: string;
  ownerEmail?: string;
}

/**
 * Public Sanitized DTO (strips exact door/plot/DEWA/municipality numbers for White-Caves-Web)
 */
export interface PublicRentalViewDTO {
  pNumber: string;
  masterProject: string;
  clusterName: string;
  clusterSlug: string;
  statusLabel: string;
  layoutLabel: string;
  bedrooms: number;
  propertyType: 'TOWNHOUSE' | 'VILLA' | 'APARTMENT';
  actualAreaSqFt: number;
  askingRentAed: number | null;
  chequesCount: number | null;
}

/**
 * Pure FP Encoder: Converts human text from CSV/Sheets into compact integer codes (like `ProjectInD2` lookup)
 */
export function encodeClusterName(rawName: string): number | null {
  if (!rawName) return null;
  const normalized = rawName.trim().toLowerCase().replace(/@\s*akoya\s*oxygen/g, '').replace(/cluster/g, '').trim();
  const match = Object.values(DAMAC_HILLS_2_CLUSTERS).find(
    (c: any) => c.name.toLowerCase() === normalized || c.slug === normalized || normalized.includes(c.name.toLowerCase())
  );
  return match ? match.code : null;
}

export function encodeStatusLabel(rawStatus: string): PropertyStatusCode | null {
  if (!rawStatus) return null;
  const normalized = rawStatus.trim().toLowerCase();
  // Exact match first to differentiate "vacant" from "looks vacant"
  const exact = Object.values(PROPERTY_STATUS_DICTIONARY).find(
    (s: any) => s.label.toLowerCase() === normalized
  );
  if (exact) return exact.code;

  const substring = Object.values(PROPERTY_STATUS_DICTIONARY).find(
    (s: any) => s.label.toLowerCase().includes(normalized)
  );
  return substring ? substring.code : null;
}

/**
 * Pure FP Hydrator (Replaces `Akoya PMS 1` Dashboard VLOOKUP Formulas + Enforces Public Privacy)
 */
export function hydratePublicRentalView(record: CompactAkoyaPropertyRecord): PublicRentalViewDTO | null {
  const status = PROPERTY_STATUS_DICTIONARY[record.statusCode];
  if (!status || !status.isRentable || status.publicVisibility !== 'AVAILABLE') {
    return null;
  }

  const cluster = DAMAC_HILLS_2_CLUSTERS[record.projectCode] ?? {
    code: record.projectCode,
    slug: 'damac-hills-2',
    name: 'DAMAC Hills 2',
    masterProject: 'DAMAC Hills 2' as const,
  };

  const layout = D2_LAYOUT_DICTIONARY[record.layoutCode?.toUpperCase()] ?? {
    code: record.layoutCode || 'TOWNHOUSE',
    label: record.layoutCode || 'Townhouse',
    bedrooms: 3,
    propertyType: 'TOWNHOUSE' as const,
  };

  return {
    pNumber: record.pNumber,
    masterProject: cluster.masterProject,
    clusterName: cluster.name,
    clusterSlug: cluster.slug,
    statusLabel: status.label,
    layoutLabel: layout.label,
    bedrooms: layout.bedrooms,
    propertyType: layout.propertyType,
    actualAreaSqFt: record.actualAreaSqFt,
    askingRentAed: record.askingRentAed ?? null,
    chequesCount: record.chequesCount ?? null,
  };
}
