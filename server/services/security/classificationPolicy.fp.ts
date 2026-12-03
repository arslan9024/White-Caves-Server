/**
 * AEG-051: 3-Tier Need-to-Know & Fail-Closed Allowlist Law
 * Pure FP classification policy and fail-closed DTO projectors.
 */

export type DataClassification = 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL';

export interface ClassificationViewer {
  id?: string | number | null;
  role?: string | null;
  departmentCode?: string | null;
  isStepUpVerified?: boolean;
}

const TIER_RANK: Record<DataClassification, number> = {
  PUBLIC: 0,
  INTERNAL: 1,
  CONFIDENTIAL: 2,
};

/**
 * Resolves the maximum classification tier a viewer is authorized to access.
 * - MD (Floor 13) -> CONFIDENTIAL
 * - Authenticated internal staff -> INTERNAL
 * - Unauthenticated / external -> PUBLIC
 */
export function resolveMaxClearance(viewer?: ClassificationViewer | null): DataClassification {
  if (!viewer || !viewer.role) return 'PUBLIC';
  const normalizedRole = String(viewer.role).trim().toUpperCase();
  if (normalizedRole === 'MD' || normalizedRole === 'MANAGING_DIRECTOR' || normalizedRole === 'FOUNDER') {
    return 'CONFIDENTIAL';
  }
  return 'INTERNAL';
}

export function hasRequiredClearance(
  viewer: ClassificationViewer | null | undefined,
  required: DataClassification
): boolean {
  const maxTier = resolveMaxClearance(viewer);
  return TIER_RANK[maxTier] >= TIER_RANK[required];
}

// ─── Property Allowlist DTO Projectors (Fail-Closed) ─────────────────────────

export interface PublicPropertyDto {
  id: string;
  title: string;
  cluster: string;
  community: string;
  propertyType: string;
  purpose: string;
  priceAed: number;
  bedrooms: number | null;
  bathrooms: number | null;
  areaSqFt: number | null;
  mediaUrls: string[];
  reraOrn: string | null;
  trakheesiPermitNo: string | null;
}

export interface InternalPropertyDto extends PublicPropertyDto {
  unitNumber: string | null;
  assignedAgentId: string | null;
  departmentCode: string | null;
  status: string;
}

export interface ConfidentialPropertyDto extends InternalPropertyDto {
  ownerName: string | null;
  ownerPhone: string | null;
  ownerEmail: string | null;
  dewaNumber: string | null;
  plotNumber: string | null;
  municipalityNumber: string | null;
  commissionAed: number | null;
}

type RawRecord = Record<string, unknown>;

const asString = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : v != null ? String(v) : fallback);
const asOptString = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const asNumber = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || fallback);
const asOptNumber = (v: unknown): number | null => {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const asStringArray = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((item): item is string => typeof item === 'string') : [];

export function toPublicPropertyDto(raw: RawRecord): PublicPropertyDto {
  return {
    id: asString(raw.id),
    title: asString(raw.title ?? raw.name),
    cluster: asString(raw.cluster ?? raw.buildingName),
    community: asString(raw.community ?? raw.location),
    propertyType: asString(raw.propertyType ?? raw.type),
    purpose: asString(raw.purpose ?? raw.listingType),
    priceAed: asNumber(raw.priceAed ?? raw.price),
    bedrooms: asOptNumber(raw.bedrooms),
    bathrooms: asOptNumber(raw.bathrooms),
    areaSqFt: asOptNumber(raw.areaSqFt ?? raw.size),
    mediaUrls: asStringArray(raw.mediaUrls ?? raw.images),
    reraOrn: asOptString(raw.reraOrn),
    trakheesiPermitNo: asOptString(raw.trakheesiPermitNo),
  };
}

export function toInternalPropertyDto(raw: RawRecord): InternalPropertyDto {
  return {
    ...toPublicPropertyDto(raw),
    unitNumber: asOptString(raw.unitNumber),
    assignedAgentId: asOptString(raw.assignedAgentId),
    departmentCode: asOptString(raw.departmentCode),
    status: asString(raw.status, 'ACTIVE'),
  };
}

export function toConfidentialPropertyDto(raw: RawRecord): ConfidentialPropertyDto {
  return {
    ...toInternalPropertyDto(raw),
    ownerName: asOptString(raw.ownerName),
    ownerPhone: asOptString(raw.ownerPhone),
    ownerEmail: asOptString(raw.ownerEmail),
    dewaNumber: asOptString(raw.dewaNumber),
    plotNumber: asOptString(raw.plotNumber),
    municipalityNumber: asOptString(raw.municipalityNumber),
    commissionAed: asOptNumber(raw.commissionAed),
  };
}

// ─── Lead Allowlist DTO Projectors ───────────────────────────────────────────

export interface InternalLeadDto {
  id: string;
  name: string;
  stage: string;
  source: string;
  assignedAgentId: string | null;
  budgetAed: number | null;
}

export interface ConfidentialLeadDto extends InternalLeadDto {
  phone: string | null;
  email: string | null;
  passportOrEmiratesId: string | null;
  bankDetails: string | null;
}

export function toInternalLeadDto(raw: RawRecord): InternalLeadDto {
  return {
    id: asString(raw.id),
    name: asString(raw.name ?? raw.fullName),
    stage: asString(raw.stage ?? raw.status, 'NEW'),
    source: asString(raw.source, 'DIRECT'),
    assignedAgentId: asOptString(raw.assignedAgentId),
    budgetAed: asOptNumber(raw.budgetAed ?? raw.budget),
  };
}

export function toConfidentialLeadDto(raw: RawRecord): ConfidentialLeadDto {
  return {
    ...toInternalLeadDto(raw),
    phone: asOptString(raw.phone),
    email: asOptString(raw.email),
    passportOrEmiratesId: asOptString(raw.passportOrEmiratesId),
    bankDetails: asOptString(raw.bankDetails),
  };
}

// ─── Employee Allowlist DTO Projectors ───────────────────────────────────────

export interface InternalEmployeeDto {
  id: string;
  name: string;
  role: string;
  departmentCode: string | null;
  workEmail: string | null;
}

export interface ConfidentialEmployeeDto extends InternalEmployeeDto {
  salaryAed: number | null;
  iban: string | null;
  passportNumber: string | null;
  emiratesId: string | null;
}

export function toInternalEmployeeDto(raw: RawRecord): InternalEmployeeDto {
  return {
    id: asString(raw.id),
    name: asString(raw.name ?? raw.fullName),
    role: asString(raw.role, 'EMPLOYEE'),
    departmentCode: asOptString(raw.departmentCode),
    workEmail: asOptString(raw.workEmail ?? raw.email),
  };
}

export function toConfidentialEmployeeDto(raw: RawRecord): ConfidentialEmployeeDto {
  return {
    ...toInternalEmployeeDto(raw),
    salaryAed: asOptNumber(raw.salaryAed ?? raw.salary),
    iban: asOptString(raw.iban),
    passportNumber: asOptString(raw.passportNumber),
    emiratesId: asOptString(raw.emiratesId),
  };
}
