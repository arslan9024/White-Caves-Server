/**
 * @file server/services/ontology/actorRankMobility.fp.ts
 * @description Pure functional rankTier mobility (PROMOTE_ACTOR, DEMOTE_ACTOR, TRANSFER_ACTOR)
 *   with 1-12-9-12-9 capacity guardrails and JIT Tier 4 Workstation lifecycle.
 * @governance AEG-042 (< 350 lines), AEG-046 (Pure FP), AEG-047 (Strict TypeScript)
 */

export type RankTier = 'SUPERVISOR' | 'AMGR' | 'MANAGER' | 'DIRECTOR';

export const RANK_TIER_ORDER: readonly RankTier[] = [
  'SUPERVISOR',
  'AMGR',
  'MANAGER',
  'DIRECTOR',
] as const;

export const TIER_CAPACITY_LIMITS: Record<RankTier, number> = {
  DIRECTOR: 12,   // 12 Departments under WhiteCaves
  MANAGER: 9,     // 9 Divisions per Department (108 total)
  AMGR: 12,       // 12 Sections per Division (1,296 total)
  SUPERVISOR: 9,  // 9 JIT Workstations per Section (11,664 max)
} as const;

export const RANK_TO_RBAC_ROLE: Record<RankTier, string> = {
  DIRECTOR: 'ROLE_DEPARTMENT_DIRECTOR',
  MANAGER: 'ROLE_DEPARTMENT_MANAGER',
  AMGR: 'ROLE_ASSISTANT_MANAGER',
  SUPERVISOR: 'ROLE_SUPERVISOR',
} as const;

export interface ActorAssignment {
  readonly employeeId: string;
  readonly rankTier: RankTier;
  readonly stationedAtObjectId: string;
  readonly workstationId: string | null;
  readonly rbacRole: string;
  readonly historicalXp: number;
  readonly dealIds: readonly string[];
  readonly auditIds: readonly string[];
}

export interface MobilityState {
  readonly actors: Readonly<Record<string, ActorAssignment>>;
  readonly objectOccupancy: Readonly<Record<string, number>>;
  readonly materializedWorkstations: Readonly<Record<string, string>>;
}

export interface MobilityResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly state: MobilityState;
  readonly materializedWorkstationId?: string | null;
  readonly releasedWorkstationId?: string | null;
}

export function validateTierCapacity(
  targetTier: RankTier,
  currentOccupancy: number
): { readonly valid: boolean; readonly reason?: string } {
  const limit = TIER_CAPACITY_LIMITS[targetTier];
  if (currentOccupancy >= limit) {
    return {
      valid: false,
      reason: `Target tier ${targetTier} is at full capacity (${currentOccupancy}/${limit})`,
    };
  }
  return { valid: true };
}

function buildWorkstationId(sectionId: string, employeeId: string): string {
  return `WS-${sectionId}-${employeeId}`;
}

export function promoteActor(
  state: MobilityState,
  employeeId: string,
  targetObjectId: string
): MobilityResult {
  const actor = state.actors[employeeId];
  if (!actor) {
    return { ok: false, error: `Actor ${employeeId} not found`, state };
  }

  const currentIdx = RANK_TIER_ORDER.indexOf(actor.rankTier);
  if (currentIdx === -1 || currentIdx >= RANK_TIER_ORDER.length - 1) {
    return { ok: false, error: `Actor ${employeeId} is already at highest rank (${actor.rankTier})`, state };
  }

  const nextTier = RANK_TIER_ORDER[currentIdx + 1];
  const occupancy = state.objectOccupancy[targetObjectId] ?? 0;
  const capacityCheck = validateTierCapacity(nextTier, occupancy);
  if (!capacityCheck.valid) {
    return { ok: false, error: capacityCheck.reason, state };
  }

  const releasedWorkstationId = actor.workstationId;
  const nextWorkstations = { ...state.materializedWorkstations };
  if (releasedWorkstationId) {
    delete nextWorkstations[releasedWorkstationId];
  }

  const updatedActor: ActorAssignment = {
    ...actor,
    rankTier: nextTier,
    stationedAtObjectId: targetObjectId,
    workstationId: null,
    rbacRole: RANK_TO_RBAC_ROLE[nextTier],
  };

  return {
    ok: true,
    releasedWorkstationId,
    state: {
      actors: { ...state.actors, [employeeId]: updatedActor },
      objectOccupancy: {
        ...state.objectOccupancy,
        [actor.stationedAtObjectId]: Math.max(0, (state.objectOccupancy[actor.stationedAtObjectId] ?? 1) - 1),
        [targetObjectId]: occupancy + 1,
      },
      materializedWorkstations: nextWorkstations,
    },
  };
}

export function demoteActor(
  state: MobilityState,
  employeeId: string,
  targetObjectId: string
): MobilityResult {
  const actor = state.actors[employeeId];
  if (!actor) {
    return { ok: false, error: `Actor ${employeeId} not found`, state };
  }

  const currentIdx = RANK_TIER_ORDER.indexOf(actor.rankTier);
  if (currentIdx <= 0) {
    return { ok: false, error: `Actor ${employeeId} is already at lowest rank (${actor.rankTier})`, state };
  }

  const prevTier = RANK_TIER_ORDER[currentIdx - 1];
  const occupancy = state.objectOccupancy[targetObjectId] ?? 0;
  const capacityCheck = validateTierCapacity(prevTier, occupancy);
  if (!capacityCheck.valid) {
    return { ok: false, error: capacityCheck.reason, state };
  }

  const materializedWorkstationId =
    prevTier === 'SUPERVISOR' ? buildWorkstationId(targetObjectId, employeeId) : null;
  const nextWorkstations = { ...state.materializedWorkstations };
  if (materializedWorkstationId) {
    nextWorkstations[materializedWorkstationId] = employeeId;
  }

  const updatedActor: ActorAssignment = {
    ...actor,
    rankTier: prevTier,
    stationedAtObjectId: targetObjectId,
    workstationId: materializedWorkstationId,
    rbacRole: RANK_TO_RBAC_ROLE[prevTier],
  };

  return {
    ok: true,
    materializedWorkstationId,
    state: {
      actors: { ...state.actors, [employeeId]: updatedActor },
      objectOccupancy: {
        ...state.objectOccupancy,
        [actor.stationedAtObjectId]: Math.max(0, (state.objectOccupancy[actor.stationedAtObjectId] ?? 1) - 1),
        [targetObjectId]: occupancy + 1,
      },
      materializedWorkstations: nextWorkstations,
    },
  };
}

export function transferActor(
  state: MobilityState,
  employeeId: string,
  targetObjectId: string
): MobilityResult {
  const actor = state.actors[employeeId];
  if (!actor) {
    return { ok: false, error: `Actor ${employeeId} not found`, state };
  }

  const occupancy = state.objectOccupancy[targetObjectId] ?? 0;
  const capacityCheck = validateTierCapacity(actor.rankTier, occupancy);
  if (!capacityCheck.valid) {
    return { ok: false, error: capacityCheck.reason, state };
  }

  const nextWorkstations = { ...state.materializedWorkstations };
  let nextWorkstationId: string | null = actor.workstationId;
  if (actor.rankTier === 'SUPERVISOR') {
    if (actor.workstationId) {
      delete nextWorkstations[actor.workstationId];
    }
    nextWorkstationId = buildWorkstationId(targetObjectId, employeeId);
    nextWorkstations[nextWorkstationId] = employeeId;
  }

  const updatedActor: ActorAssignment = {
    ...actor,
    stationedAtObjectId: targetObjectId,
    workstationId: nextWorkstationId,
  };

  return {
    ok: true,
    materializedWorkstationId: nextWorkstationId,
    releasedWorkstationId: actor.workstationId,
    state: {
      actors: { ...state.actors, [employeeId]: updatedActor },
      objectOccupancy: {
        ...state.objectOccupancy,
        [actor.stationedAtObjectId]: Math.max(0, (state.objectOccupancy[actor.stationedAtObjectId] ?? 1) - 1),
        [targetObjectId]: occupancy + 1,
      },
      materializedWorkstations: nextWorkstations,
    },
  };
}
