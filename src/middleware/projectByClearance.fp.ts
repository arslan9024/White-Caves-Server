// 1. Pure FP 4-Tier Clearance Projection & Ownership Filtering (AEG-043-P, AEG-046, AEG-051)
export type ClearanceTier =
  | 'PUBLIC'
  | 'INTERNAL_MASKED'
  | 'INTERNAL_SCOPED'
  | 'CONFIDENTIAL_MD';

export type ScopedRole =
  | 'CAPTAIN'
  | 'AGENT'
  | 'LANDLORD'
  | 'TENANT'
  | 'BUYER'
  | 'SELLER'
  | 'MANAGING_DIRECTOR'
  | 'MD';

export interface CallerContext {
  userId?: string;
  role?: string;
  isVerifiedMd?: boolean;
}

export const TIER_1_PUBLIC_FIELDS = [
  'id',
  'clusterName',
  'community',
  'bedrooms',
  'bathrooms',
  'areaSqFt',
  'askingPrice',
  'trakheesiPermitNo',
  'publicPhotos',
] as const;

export const TIER_2_FORBIDDEN_PUBLIC_FIELDS = [
  'doorNumber',
  'plotNumber',
  'sdNumber',
  'municipalityNo',
  'dewaPremiseNo',
  'ownerName',
  'ownerPhone',
  'ownerEmail',
  'commissionSplit',
] as const;

export const TIER_2_SCOPED_FIELDS = [
  ...TIER_1_PUBLIC_FIELDS,
  'doorNumber',
  'plotNumber',
  'sdNumber',
  'municipalityNo',
  'dewaPremiseNo',
  'ownerName',
  'ownerPhone',
  'ownerEmail',
] as const;

export const TIER_3_CONFIDENTIAL_FIELDS = [
  ...TIER_2_SCOPED_FIELDS,
  'commissionSplit',
  'internalNotes',
  'vatReserve',
  'corporateTaxReserve',
] as const;

const MD_ALLOWED_USER_IDS: ReadonlySet<string> = new Set(
  (process.env.MD_FOUNDER_USER_IDS ?? 'md-01,arslan-malik')
    .split(',')
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean),
);

/**
 * 2. Strict single-user MD verification:
 * Requires role === 'MANAGING_DIRECTOR' (or 'MD') AND verified Founder/MD user ID allowlist.
 */
export function isVerifiedManagingDirector(caller?: CallerContext | null): boolean {
  if (!caller?.userId || !caller.role) return false;
  const role = caller.role.trim().toUpperCase();
  const isMdRole = role === 'MANAGING_DIRECTOR' || role === 'MD';
  if (!isMdRole) return false;
  return MD_ALLOWED_USER_IDS.has(caller.userId.trim().toLowerCase());
}

/**
 * 3. Resolves the caller's clearance tier for a record.
 */
export function resolveClearanceTier(
  caller?: CallerContext | null,
  isRecordOwner = false,
): ClearanceTier {
  if (!caller?.userId || !caller.role) {
    return 'PUBLIC';
  }
  if (isVerifiedManagingDirector(caller)) {
    return 'CONFIDENTIAL_MD';
  }
  if (isRecordOwner) {
    return 'INTERNAL_SCOPED';
  }
  return 'INTERNAL_MASKED';
}

/**
 * 4. Fail-closed DTO projection by clearance tier.
 * Strips all fields not explicitly permitted for the resolved tier.
 */
export function projectByClearance<T extends Record<string, unknown>>(
  entity: T,
  tier: ClearanceTier,
): Partial<T> {
  if (tier === 'CONFIDENTIAL_MD') {
    return { ...entity };
  }

  const allowedKeys: readonly string[] =
    tier === 'INTERNAL_SCOPED' ? TIER_2_SCOPED_FIELDS : TIER_1_PUBLIC_FIELDS;

  const projected: Partial<T> = {};
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(entity, key)) {
      (projected as Record<string, unknown>)[key] = entity[key];
    }
  }

  if (tier === 'INTERNAL_MASKED') {
    (projected as Record<string, unknown>).maskedNotice =
      'Unit: •••• | DEWA: •••• — Sign in to unlock';
  }

  return projected;
}

/**
 * 5. Builds strict record-level ownership Prisma/query filter per role.
 * Ensures Captain (e.g., Jerry), Agent, Landlord, Tenant, Buyer, Seller only see their own records.
 */
export function buildOwnershipWhereClause(
  caller?: CallerContext | null,
): Record<string, string> | null {
  if (!caller?.userId || !caller.role) return null;
  if (isVerifiedManagingDirector(caller)) return {};

  const role = caller.role.trim().toUpperCase();
  const userId = caller.userId.trim();

  switch (role) {
    case 'CAPTAIN':
    case 'ACTING_CAPTAIN':
    case 'SQUAD_CAPTAIN':
      return { captainId: userId };
    case 'AGENT':
      return { agentId: userId };
    case 'LANDLORD':
      return { landlordId: userId };
    case 'TENANT':
      return { tenantId: userId };
    case 'BUYER':
      return { buyerId: userId };
    case 'SELLER':
      return { sellerId: userId };
    default:
      return { ownerId: userId };
  }
}
