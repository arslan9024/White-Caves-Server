/**
 * @file shared/contracts/ontologyRelation.contract.ts
 * @description Canonical RUP Triad Ontology node, edge, pagination & triad response contracts.
 * @governance AEG-042 (< 350 lines), AEG-047 (Strict TypeScript)
 */

import type {
  BranchScope,
  OntologyKind,
  RegistryDomain,
} from './ontologyDomain.contract.js';

export type RelationVerb =
  | 'OWNS'
  | 'HOSTS'
  | 'SHARES_REGISTRY'
  | 'REPORTS_TO'
  | 'EXECUTES'
  | 'MUTATES'
  | 'GUARDS'
  | 'CO_BROKES'
  | 'SOURCES';

export interface OntologyNode {
  id: string;
  kind: OntologyKind;
  domain?: RegistryDomain;
  branchScope: BranchScope;
  tierLevel: number;
  label: string;
  subtitle?: string;
  isVacant?: boolean;
  masked?: boolean;
  meta?: Record<string, string | number | boolean>;
}

export interface OntologyEdge {
  id: string;
  source: string;
  target: string;
  sourceKind: OntologyKind;
  targetKind: OntologyKind;
  verb: RelationVerb;
  isCrossDomain?: boolean;
  aegisGate?: string;
}

export interface PaginatedOntologySlice {
  nodes: OntologyNode[];
  edges: OntologyEdge[];
  nextCursor: string | null;
  totalCount: number;
  parentId: string | null;
  depth: number;
}

export interface RupTriadResponse {
  focusNode: OntologyNode;
  actors: OntologyNode[];
  actions: OntologyNode[];
  objects: OntologyNode[];
  edges: OntologyEdge[];
}
