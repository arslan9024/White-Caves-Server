/**
 * @file server/services/ontology/ontologyRegistry.fp.ts
 * @description Pure functional SRE Ontology Registry (Objects, Actors, Actions) with AEG-043-P masking
 * @compliance AEG-042 (< 350 lines), AEG-043-P (Public Privacy Law), AEG-046 (Hybrid OOP/FP)
 */

import {
  AEG_043_P_MASKED_FIELDS,
  type ActionNode,
  type ActionType,
  type ActorNode,
  type ActorType,
  type ObjectNode,
  type OntologyBranch,
  type OntologySummary,
} from '../../../shared/contracts/whiteCavesOntology';

const OBJECT_NODES: readonly ObjectNode[] = [
  {
    id: 'WHITE_CAVES',
    name: 'White Caves',
    level: 0,
    stereotype: 'ROOT',
    parentIds: [],
    childIds: ['THE_HUB', 'AICC_SANCTUM'],
  },
  {
    id: 'THE_HUB',
    name: 'The Hub (HQ — 13-Floor Tower)',
    level: 1,
    stereotype: 'BRANCH',
    parentIds: ['WHITE_CAVES'],
    childIds: ['FLOOR_13_EXEC', 'DEPARTMENTS', 'ROLES', 'EMPLOYEES', 'PROPERTIES', 'STAKEHOLDERS', 'LEADS', 'DEALS'],
  },
  {
    id: 'AICC_SANCTUM',
    name: 'AICC-Sanctum (AI Workforce Mesh)',
    level: 1,
    stereotype: 'BRANCH',
    parentIds: ['WHITE_CAVES'],
    childIds: ['SOVEREIGN_COUNCIL', 'DEPARTMENTS', 'ROLES', 'EMPLOYEES', 'PROPERTIES', 'STAKEHOLDERS', 'LEADS', 'DEALS'],
  },
  {
    id: 'FLOOR_13_EXEC',
    name: 'Floor 13: Executive Office (MD)',
    level: 2,
    stereotype: 'TIER_NODE',
    parentIds: ['THE_HUB'],
    childIds: [],
  },
  {
    id: 'SOVEREIGN_COUNCIL',
    name: 'Sovereign Council (AI Zoe COO)',
    level: 2,
    stereotype: 'TIER_NODE',
    parentIds: ['AICC_SANCTUM'],
    childIds: [],
  },
  {
    id: 'DEPARTMENTS',
    name: 'Departments (DEPT_01..DEPT_12)',
    level: 2,
    stereotype: 'REGISTRY_CONTAINER',
    parentIds: ['THE_HUB', 'AICC_SANCTUM'],
    childIds: ['DEPT_01', 'DEPT_02', 'DEPT_03', 'DEPT_04', 'DEPT_05', 'DEPT_06'],
  },
  {
    id: 'ROLES',
    name: 'Roles (UserRoles RBAC & JobRoles)',
    level: 2,
    stereotype: 'REGISTRY_CONTAINER',
    parentIds: ['THE_HUB', 'AICC_SANCTUM'],
    childIds: [],
  },
  {
    id: 'EMPLOYEES',
    name: 'Employees (HumanStaff, Hunters, AIPersonas)',
    level: 2,
    stereotype: 'REGISTRY_CONTAINER',
    parentIds: ['THE_HUB', 'AICC_SANCTUM'],
    childIds: [],
  },
  {
    id: 'PROPERTIES',
    name: 'Properties (Projects, Clusters, Units)',
    level: 2,
    stereotype: 'REGISTRY_CONTAINER',
    parentIds: ['THE_HUB', 'AICC_SANCTUM'],
    childIds: [],
    maskedFields: AEG_043_P_MASKED_FIELDS,
  },
  {
    id: 'STAKEHOLDERS',
    name: 'Stakeholders (Landlords, Sellers, Tenants, Buyers)',
    level: 2,
    stereotype: 'REGISTRY_CONTAINER',
    parentIds: ['THE_HUB', 'AICC_SANCTUM'],
    childIds: [],
    maskedFields: ['ownerContact'],
  },
  {
    id: 'LEADS',
    name: 'Leads (Inbound, WhatsApp Linda, Viewings)',
    level: 2,
    stereotype: 'REGISTRY_CONTAINER',
    parentIds: ['THE_HUB', 'AICC_SANCTUM'],
    childIds: [],
  },
  {
    id: 'DEALS',
    name: 'Deals (Leasing, Sales, DLD Forms, PDC, FTA 5% VAT)',
    level: 2,
    stereotype: 'REGISTRY_CONTAINER',
    parentIds: ['THE_HUB', 'AICC_SANCTUM'],
    childIds: [],
  },
];

const ACTOR_NODES: readonly ActorNode[] = [
  {
    id: 'ACT_MD_01',
    name: 'Arslan Malik (MD)',
    actorType: 'HUMAN_STAFF',
    branch: 'THE_HUB',
    departmentId: 'DEPT_12',
    userRoleId: 'ROLE_MD',
    jobRoleId: 'JOB_MD_01',
    privacyClearanceTier: 'CONFIDENTIAL',
    progressiveUnlockStatus: 'UNLOCKED',
  },
  {
    id: 'ACT_AEGIS_STERLING',
    name: 'Aegis-Sterling',
    actorType: 'AI_EXECUTIVE',
    branch: 'AICC_SANCTUM',
    departmentId: 'DEPT_05',
    userRoleId: 'ROLE_SYSTEM_ADMIN',
    jobRoleId: 'JOB_SOVEREIGN_ARCH',
    privacyClearanceTier: 'CONFIDENTIAL',
    progressiveUnlockStatus: 'UNLOCKED',
  },
  {
    id: 'ACT_ZOE_COO',
    name: 'Zoe (AI COO)',
    actorType: 'AI_EXECUTIVE',
    branch: 'AICC_SANCTUM',
    departmentId: 'DEPT_12',
    userRoleId: 'ROLE_AI_COO',
    jobRoleId: 'JOB_COO_AI',
    privacyClearanceTier: 'CONFIDENTIAL',
    progressiveUnlockStatus: 'UNLOCKED',
  },
  {
    id: 'ACT_LINDA_WA',
    name: 'Linda (WhatsApp A2A)',
    actorType: 'AI_BUSINESS_ASSISTANT',
    branch: 'AICC_SANCTUM',
    departmentId: 'DEPT_06',
    userRoleId: 'ROLE_AI_AGENT',
    jobRoleId: 'JOB_WA_CONCIERGE',
    privacyClearanceTier: 'INTERNAL',
    progressiveUnlockStatus: 'PARTIAL',
  },
  {
    id: 'ACT_DINA_COLSON',
    name: 'Dina Colson (The Valley)',
    actorType: 'EXTERNAL_HUNTER',
    branch: 'THE_HUB',
    departmentId: 'DEPT_07',
    userRoleId: 'ROLE_HUNTER',
    jobRoleId: 'JOB_HUNTER_VALLEY',
    privacyClearanceTier: 'PUBLIC',
    progressiveUnlockStatus: 'PARTIAL',
  },
  {
    id: 'ACT_YAMINA_BELKASEM',
    name: 'Yamina Belkasem (DAMAC Hills 2)',
    actorType: 'EXTERNAL_HUNTER',
    branch: 'THE_HUB',
    departmentId: 'DEPT_07',
    userRoleId: 'ROLE_HUNTER',
    jobRoleId: 'JOB_HUNTER_DH2',
    privacyClearanceTier: 'PUBLIC',
    progressiveUnlockStatus: 'PARTIAL',
  },
  {
    id: 'ACT_MESH_T1_108',
    name: 'Track 1 Engineering Mesh (108 Nodes)',
    actorType: 'AI_ENGINEERING_NODE',
    branch: 'AICC_SANCTUM',
    departmentId: 'DEPT_05',
    userRoleId: 'ROLE_AI_ENGINEER',
    jobRoleId: 'JOB_MESH_ENG',
    privacyClearanceTier: 'INTERNAL',
    progressiveUnlockStatus: 'UNLOCKED',
  },
  {
    id: 'ACT_MESH_T2_120',
    name: 'Track 2 Zoe Business Assistants (120 Nodes)',
    actorType: 'AI_BUSINESS_ASSISTANT',
    branch: 'AICC_SANCTUM',
    departmentId: 'DEPT_06',
    userRoleId: 'ROLE_AI_ASSISTANT',
    jobRoleId: 'JOB_MESH_BIZ',
    privacyClearanceTier: 'INTERNAL',
    progressiveUnlockStatus: 'UNLOCKED',
  },
];

const ACTION_NODES: readonly ActionNode[] = [
  {
    id: 'ACTN_QUALIFY_LEAD',
    name: 'Qualify Inbound WhatsApp Lead',
    actionType: 'RUP_TASK',
    initiatorActorRoles: ['JOB_WA_CONCIERGE', 'JOB_MESH_BIZ'],
    targetObjectId: 'LEADS',
    guardrailRules: ['aiGuardrail.fp.ts', 'tokenGovernor', 'AEG-043-P'],
    auditEventOutput: 'LEAD_QUALIFIED_EVENT',
  },
  {
    id: 'ACTN_VERIFY_LISTING',
    name: 'Verify Property Inventory & Mask Vault',
    actionType: 'FIFO_QUEUE_ITEM',
    initiatorActorRoles: ['JOB_HUNTER_VALLEY', 'JOB_HUNTER_DH2'],
    targetObjectId: 'PROPERTIES',
    guardrailRules: ['AEG-043-P', 'RERA_PERMIT_CHECK'],
    auditEventOutput: 'PROPERTY_VERIFIED_EVENT',
  },
  {
    id: 'ACTN_ISSUE_EJARI_DEAL',
    name: 'Execute DLD/Ejari Deal & 5% VAT Ledger',
    actionType: 'COMMAND',
    initiatorActorRoles: ['JOB_MD_01', 'JOB_COO_AI'],
    targetObjectId: 'DEALS',
    guardrailRules: ['DLD_IDEMPOTENCY', 'FTA_VAT_5PCT', 'AEG-043-P'],
    auditEventOutput: 'DEAL_COMPLETED_EVENT',
  },
];

export function getOntologyObjects(): readonly ObjectNode[] {
  return OBJECT_NODES;
}

export function filterOntologyActors(filters: {
  branch?: OntologyBranch;
  departmentId?: string;
  actorType?: ActorType;
}): readonly ActorNode[] {
  return ACTOR_NODES.filter(actor => {
    if (filters.branch && actor.branch !== filters.branch) return false;
    if (filters.departmentId && actor.departmentId !== filters.departmentId) return false;
    if (filters.actorType && actor.actorType !== filters.actorType) return false;
    return true;
  });
}

export function filterOntologyActions(filters: {
  targetObjectId?: string;
  jobRoleId?: string;
  actionType?: ActionType;
}): readonly ActionNode[] {
  return ACTION_NODES.filter(action => {
    if (filters.targetObjectId && action.targetObjectId !== filters.targetObjectId) return false;
    if (filters.jobRoleId && !action.initiatorActorRoles.includes(filters.jobRoleId)) return false;
    if (filters.actionType && action.actionType !== filters.actionType) return false;
    return true;
  });
}

export function getOntologySummary(): OntologySummary {
  return {
    objectCount: OBJECT_NODES.length,
    actorCount: ACTOR_NODES.length,
    actionCount: ACTION_NODES.length,
    healthParity: 'SYNCED',
    updatedAt: new Date().toISOString(),
  };
}
