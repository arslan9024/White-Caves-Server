/**
 * @file server/services/ontology/ontologyBranches.data.ts
 * @description Static DAG skeleton: Level 0 WhiteCaves -> Level 1 TheHub + AICCSanctum -> Level 2 Shared Registries.
 * @governance AEG-042 (< 350 lines), AEG-047 (Strict TypeScript)
 */

import type {
  OntologyEdge,
  OntologyNode,
} from '../../../shared/contracts/ontologyRelation.contract.js';

export const ONTOLOGY_ROOT_NODES: readonly OntologyNode[] = [
  {
    id: 'WHITE_CAVES_ROOT',
    kind: 'OBJECT',
    branchScope: 'ROOT',
    tierLevel: 0,
    label: 'White Caves Real Estate LLC',
    subtitle: 'Sovereign Root · Dubai, UAE',
  },
  {
    id: 'BRANCH_THE_HUB',
    kind: 'OBJECT',
    branchScope: 'THE_HUB',
    tierLevel: 1,
    label: 'TheHub (Human CRM)',
    subtitle: 'Floors 1–13 · Human Workforce & Operations',
  },
  {
    id: 'BRANCH_AICC_SANCTUM',
    kind: 'OBJECT',
    branchScope: 'AICC_SANCTUM',
    tierLevel: 1,
    label: 'AICCSanctum (AI Workforce)',
    subtitle: 'AI Zoe (COO) & Autonomous Personas',
  },
  {
    id: 'FLOOR_13_MD_OFFICE',
    kind: 'OBJECT',
    domain: 'DEPARTMENTS',
    branchScope: 'THE_HUB',
    tierLevel: 2,
    label: 'Floor 13 · Managing Director Office',
    subtitle: 'MD-01 · Exclusive under TheHub',
  },
  {
    id: 'REG_DEPARTMENTS',
    kind: 'OBJECT',
    domain: 'DEPARTMENTS',
    branchScope: 'SHARED',
    tierLevel: 2,
    label: 'Departments Registry',
    subtitle: '12 Canonical Corporate Floors (DEPT-01..DEPT-12)',
  },
  {
    id: 'REG_EMPLOYEES',
    kind: 'OBJECT',
    domain: 'EMPLOYEES',
    branchScope: 'SHARED',
    tierLevel: 2,
    label: 'Employees Registry',
    subtitle: 'Unified HUMAN & AI Workforce Seats',
  },
  {
    id: 'REG_STAKEHOLDERS',
    kind: 'OBJECT',
    domain: 'STAKEHOLDERS',
    branchScope: 'SHARED',
    tierLevel: 2,
    label: 'Stakeholders Registry',
    subtitle: 'Gate Security, External Agents, Hunters, Vendors',
  },
  {
    id: 'REG_PROPERTIES',
    kind: 'OBJECT',
    domain: 'PROPERTIES',
    branchScope: 'SHARED',
    tierLevel: 2,
    label: 'Properties Registry',
    subtitle: 'AEG-043-P Masked Inventory',
  },
  {
    id: 'REG_LEADS',
    kind: 'OBJECT',
    domain: 'LEADS',
    branchScope: 'SHARED',
    tierLevel: 2,
    label: 'Leads Registry',
    subtitle: 'Inbound & Outbound Pipeline',
  },
  {
    id: 'REG_DEALS',
    kind: 'OBJECT',
    domain: 'DEALS',
    branchScope: 'SHARED',
    tierLevel: 2,
    label: 'Deals Registry',
    subtitle: 'DLD / Ejari Transactions',
  },
  {
    id: 'REG_CLIENTS',
    kind: 'OBJECT',
    domain: 'CLIENTS',
    branchScope: 'SHARED',
    tierLevel: 2,
    label: 'Clients Registry',
    subtitle: 'Landlords, Tenants, Buyers, Sellers',
  },
] as const;

const SHARED_REGISTRY_IDS = [
  'REG_DEPARTMENTS',
  'REG_EMPLOYEES',
  'REG_STAKEHOLDERS',
  'REG_PROPERTIES',
  'REG_LEADS',
  'REG_DEALS',
  'REG_CLIENTS',
] as const;

export const ONTOLOGY_ROOT_EDGES: readonly OntologyEdge[] = [
  {
    id: 'edge-root-thehub',
    source: 'WHITE_CAVES_ROOT',
    target: 'BRANCH_THE_HUB',
    sourceKind: 'OBJECT',
    targetKind: 'OBJECT',
    verb: 'OWNS',
  },
  {
    id: 'edge-root-aicc',
    source: 'WHITE_CAVES_ROOT',
    target: 'BRANCH_AICC_SANCTUM',
    sourceKind: 'OBJECT',
    targetKind: 'OBJECT',
    verb: 'OWNS',
  },
  {
    id: 'edge-thehub-floor13',
    source: 'BRANCH_THE_HUB',
    target: 'FLOOR_13_MD_OFFICE',
    sourceKind: 'OBJECT',
    targetKind: 'OBJECT',
    verb: 'OWNS',
  },
  ...SHARED_REGISTRY_IDS.flatMap((regId): OntologyEdge[] => [
    {
      id: `edge-thehub-${regId}`,
      source: 'BRANCH_THE_HUB',
      target: regId,
      sourceKind: 'OBJECT',
      targetKind: 'OBJECT',
      verb: 'SHARES_REGISTRY',
    },
    {
      id: `edge-aicc-${regId}`,
      source: 'BRANCH_AICC_SANCTUM',
      target: regId,
      sourceKind: 'OBJECT',
      targetKind: 'OBJECT',
      verb: 'SHARES_REGISTRY',
    },
  ]),
];
