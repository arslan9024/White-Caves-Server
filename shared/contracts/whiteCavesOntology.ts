/**
 * @file shared/contracts/whiteCavesOntology.ts
 * @description Canonical SRE Ontology Contract (Objects, Actors, Actions)
 * @compliance AEG-042 (< 350 lines), AEG-043-P (Public Privacy Law), AEG-046 (Hybrid OOP/FP)
 */

export type OntologyBranch = 'THE_HUB' | 'AICC_SANCTUM' | 'SHARED';

export type ObjectStereotype =
  | 'ROOT'
  | 'BRANCH'
  | 'REGISTRY_CONTAINER'
  | 'DOMAIN_ENTITY'
  | 'TIER_NODE';

export interface ObjectNode {
  readonly id: string;
  readonly name: string;
  readonly level: 0 | 1 | 2 | 3 | 4;
  readonly stereotype: ObjectStereotype;
  readonly parentIds: readonly string[];
  readonly childIds: readonly string[];
  readonly maskedFields?: readonly string[];
}

export type ActorType =
  | 'HUMAN_STAFF'
  | 'EXTERNAL_HUNTER'
  | 'EXTERNAL_TRUSTEE'
  | 'AI_EXECUTIVE'
  | 'AI_ENGINEERING_NODE'
  | 'AI_BUSINESS_ASSISTANT'
  | 'SYSTEM_TRIGGER';

export interface ActorNode {
  readonly id: string;
  readonly name: string;
  readonly actorType: ActorType;
  readonly branch: OntologyBranch;
  readonly departmentId: string;
  readonly userRoleId: string;
  readonly jobRoleId: string;
  readonly privacyClearanceTier: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL';
  readonly progressiveUnlockStatus?: 'LOCKED' | 'PARTIAL' | 'UNLOCKED';
}

export type ActionType = 'RUP_TASK' | 'FIFO_QUEUE_ITEM' | 'COMMAND' | 'DOMAIN_EVENT';

export interface ActionNode {
  readonly id: string;
  readonly name: string;
  readonly actionType: ActionType;
  readonly initiatorActorRoles: readonly string[];
  readonly targetObjectId: string;
  readonly guardrailRules: readonly string[];
  readonly auditEventOutput: string;
}

export interface OntologySummary {
  readonly objectCount: number;
  readonly actorCount: number;
  readonly actionCount: number;
  readonly healthParity: 'SYNCED' | 'DEGRADED';
  readonly updatedAt: string;
}

export const AEG_043_P_MASKED_FIELDS = [
  'doorNumber',
  'plotNumber',
  'sdNumber',
  'municipalityNo',
  'dewaPremiseNo',
  'ownerContact',
] as const;
