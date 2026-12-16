/**
 * @file server/services/ontology/ontologyDepartments.data.ts
 * @description Canonical 12 departments (DEPT_01..DEPT_12) attached under REG_DEPARTMENTS (Level 3).
 * @governance AEG-042 (< 350 lines), AEG-047 (Strict TypeScript)
 */

import type {
  OntologyEdge,
  OntologyNode,
} from '../../../shared/contracts/ontologyRelation.contract.js';

export interface CanonicalDepartmentSpec {
  id: string;
  code: string;
  floor: number;
  name: string;
  aiLeadPersona: string;
}

export const CANONICAL_DEPARTMENTS: readonly CanonicalDepartmentSpec[] = [
  { id: 'DEPT_01', code: 'DEPT-01', floor: 1, name: 'Customer Experience & Reception', aiLeadPersona: 'Dina Colson' },
  { id: 'DEPT_02', code: 'DEPT-02', floor: 2, name: 'Marketing & Brand Growth', aiLeadPersona: 'Yamina Belkasem' },
  { id: 'DEPT_03', code: 'DEPT-03', floor: 3, name: 'Lead Generation & Qualification', aiLeadPersona: 'Linda' },
  { id: 'DEPT_04', code: 'DEPT-04', floor: 4, name: 'Property Acquisition & Listings', aiLeadPersona: 'Zoe-Acq' },
  { id: 'DEPT_05', code: 'DEPT-05', floor: 5, name: 'Residential & Commercial Sales', aiLeadPersona: 'Zoe-Sales' },
  { id: 'DEPT_06', code: 'DEPT-06', floor: 6, name: 'Leasing & Ejari Operations', aiLeadPersona: 'Zoe-Lease' },
  { id: 'DEPT_07', code: 'DEPT-07', floor: 7, name: 'Property Management & Maintenance', aiLeadPersona: 'Zoe-PM' },
  { id: 'DEPT_08', code: 'DEPT-08', floor: 8, name: 'Legal, RERA & DLD Compliance', aiLeadPersona: 'Zoe-Legal' },
  { id: 'DEPT_09', code: 'DEPT-09', floor: 9, name: 'Finance, Escrow & VAT', aiLeadPersona: 'Zoe-Fin' },
  { id: 'DEPT_10', code: 'DEPT-10', floor: 10, name: 'Human Resources & Training', aiLeadPersona: 'Zoe-HR' },
  { id: 'DEPT_11', code: 'DEPT-11', floor: 11, name: 'Technology, AI & Telemetry', aiLeadPersona: 'Zoe-Tech' },
  { id: 'DEPT_12', code: 'DEPT-12', floor: 12, name: 'Executive, Governance & Strategy', aiLeadPersona: 'AI Zoe (COO)' },
] as const;

export const DEPARTMENT_ONTOLOGY_NODES: readonly OntologyNode[] = CANONICAL_DEPARTMENTS.map(
  (dept) => ({
    id: dept.id,
    kind: 'OBJECT',
    domain: 'DEPARTMENTS',
    branchScope: 'SHARED',
    tierLevel: 3,
    label: `Floor ${dept.floor} · ${dept.name}`,
    subtitle: `${dept.code} · AI Lead: ${dept.aiLeadPersona}`,
    meta: {
      floor: dept.floor,
      code: dept.code,
    },
  }),
);

export const DEPARTMENT_ONTOLOGY_EDGES: readonly OntologyEdge[] = CANONICAL_DEPARTMENTS.map(
  (dept) => ({
    id: `edge-reg-dept-${dept.id}`,
    source: 'REG_DEPARTMENTS',
    target: dept.id,
    sourceKind: 'OBJECT',
    targetKind: 'OBJECT',
    verb: 'OWNS',
  }),
);
