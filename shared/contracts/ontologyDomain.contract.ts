/**
 * @file shared/contracts/ontologyDomain.contract.ts
 * @description Canonical RUP Triad Ontology domain types synced across Server, Frontend & Web.
 * @governance AEG-042 (< 350 lines), AEG-047 (Strict TypeScript)
 */

export type OntologyKind = 'OBJECT' | 'ACTOR' | 'ACTION';

export type BranchScope = 'ROOT' | 'THE_HUB' | 'AICC_SANCTUM' | 'SHARED';

export type RegistryDomain =
  | 'DEPARTMENTS'
  | 'EMPLOYEES'
  | 'STAKEHOLDERS'
  | 'PROPERTIES'
  | 'LEADS'
  | 'DEALS'
  | 'CLIENTS';

export type EmployeeWorkforceType = 'HUMAN' | 'AI';

export type EmployeeSeatStatus = 'ACTIVE' | 'VACANT' | 'SUSPENDED';

export type StakeholderCategory =
  | 'GATE_SECURITY'
  | 'EXTERNAL_AGENT'
  | 'HUNTER'
  | 'DEVELOPER_OPS'
  | 'SERVICE_VENDOR';

export const CANONICAL_REGISTRY_DOMAINS: readonly RegistryDomain[] = [
  'DEPARTMENTS',
  'EMPLOYEES',
  'STAKEHOLDERS',
  'PROPERTIES',
  'LEADS',
  'DEALS',
  'CLIENTS',
] as const;
