/**
 * 1. Pure FP helpers for INTERNAL record-ownership scoping and AEG-043-P PII stripping.
 */

export const SCOPED_INTERNAL_ROLES = [
  'CAPTAIN',
  'ACTING_CAPTAIN',
  'SQUAD_CAPTAIN',
  'AGENT',
  'HUNTER',
  'LEAD_HUNTER',
  'LANDLORD',
  'TENANT',
  'SELLER',
  'BUYER',
] as const;

export type ScopedInternalRole = (typeof SCOPED_INTERNAL_ROLES)[number];

export const AEG_043_P_STRIPPED_FIELDS = [
  'doorNumber',
  'plotNumber',
  'sdNumber',
  'municipalityNo',
  'dewaPremiseNo',
  'ownerMobile',
] as const;

export type Aeg043pStrippedField = (typeof AEG_043_P_STRIPPED_FIELDS)[number];

export interface OwnershipActor {
  readonly id: string;
  readonly role: string;
}

export interface OwnableRecord {
  readonly ownerId?: string | null;
  readonly assignedToId?: string | null;
  readonly captainId?: string | null;
  readonly agentId?: string | null;
  readonly hunterId?: string | null;
  readonly landlordId?: string | null;
  readonly tenantId?: string | null;
  readonly sellerId?: string | null;
  readonly buyerId?: string | null;
}

const ROLE_OWNER_FIELD_MAP: Record<ScopedInternalRole, readonly (keyof OwnableRecord)[]> = {
  CAPTAIN: ['captainId', 'assignedToId', 'ownerId'],
  ACTING_CAPTAIN: ['captainId', 'assignedToId', 'ownerId'],
  SQUAD_CAPTAIN: ['captainId', 'assignedToId', 'ownerId'],
  AGENT: ['agentId', 'assignedToId', 'ownerId'],
  HUNTER: ['hunterId', 'assignedToId', 'ownerId'],
  LEAD_HUNTER: ['hunterId', 'assignedToId', 'ownerId'],
  LANDLORD: ['landlordId', 'ownerId'],
  TENANT: ['tenantId', 'ownerId'],
  SELLER: ['sellerId', 'ownerId'],
  BUYER: ['buyerId', 'ownerId'],
};

/**
 * 1.1 Returns true when the actor owns or is assigned to the given record.
 */
export function isRecordOwnedByActor(actor: OwnershipActor, record: OwnableRecord): boolean {
  const role = actor.role.toUpperCase().trim();
  if (role === 'MD') return true;

  const fields = (ROLE_OWNER_FIELD_MAP as Record<string, readonly (keyof OwnableRecord)[]>)[role];
  if (!fields) return false;

  return fields.some(field => record[field] === actor.id);
}

/**
 * 1.2 Filters a collection of records to only those owned by or assigned to the actor.
 */
export function scopeRecordsToActor<T extends OwnableRecord>(
  actor: OwnershipActor,
  records: readonly T[]
): T[] {
  return records.filter(record => isRecordOwnedByActor(actor, record));
}

/**
 * 1.3 Strips AEG-043-P sensitive property/owner fields for non-MD actors.
 */
export function stripAeg043pFields<T extends Record<string, unknown>>(
  actor: OwnershipActor,
  payload: T
): Omit<T, Aeg043pStrippedField> | T {
  if (actor.role.toUpperCase().trim() === 'MD') {
    return payload;
  }
  const clone: Record<string, unknown> = { ...payload };
  for (const field of AEG_043_P_STRIPPED_FIELDS) {
    delete clone[field];
  }
  return clone as Omit<T, Aeg043pStrippedField>;
}
