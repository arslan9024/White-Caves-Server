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
  { id: 'DEPT_01', code: 'DEPT-01', floor: 1, name: 'Customer Experience, Concierge & Hospitality', aiLeadPersona: 'Dina Colson' },
  { id: 'DEPT_02', code: 'DEPT-02', floor: 2, name: 'Marketing, Branding & Digital Acquisition', aiLeadPersona: 'Yamina Belkasem' },
  { id: 'DEPT_03', code: 'DEPT-03', floor: 3, name: 'Human Resources, Performance & Recruiting', aiLeadPersona: 'Linda' },
  { id: 'DEPT_04', code: 'DEPT-04', floor: 4, name: 'Technology, Systems & Digital Infrastructure', aiLeadPersona: 'Zoe-Tech' },
  {
    id: 'DEPT_05',
    code: 'DEPT-05',
    floor: 5,
    name: 'Sales, Services & Operations (Off-Plan Primary: Claire Sinclair SUP-OP-06 | Secondary Resale: Victoria Sterling SUP-SM-06)',
    aiLeadPersona: 'AI Clara (DIR-05)',
  },
  {
    id: 'DEPT_06',
    code: 'DEPT-06',
    floor: 6,
    name: 'Inventory, Leasing & Floor 6 Sales Dispatch (Ejari: Daisy SUP-LS-06 | Off-Plan: Claire Sinclair | Secondary: Victoria Sterling)',
    aiLeadPersona: 'AI Sentinel (DIR-06) / Zoe-Lease',
  },
  { id: 'DEPT_07', code: 'DEPT-07', floor: 7, name: 'Partnerships, Property Management & Hunter Network', aiLeadPersona: 'Zoe-PM' },
  { id: 'DEPT_08', code: 'DEPT-08', floor: 8, name: 'Media, Legal, RERA & DLD Compliance', aiLeadPersona: 'Zoe-Legal' },
  { id: 'DEPT_09', code: 'DEPT-09', floor: 9, name: 'Research, Analytics & Market Intelligence', aiLeadPersona: 'Zoe-Research' },
  { id: 'DEPT_10', code: 'DEPT-10', floor: 10, name: 'Accounting, Finance & Tax (5% UAE FTA VAT)', aiLeadPersona: 'Zoe-Fin' },
  { id: 'DEPT_11', code: 'DEPT-11', floor: 11, name: 'Legal, Compliance & Conveyancing Audit', aiLeadPersona: 'Zoe-Legal' },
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
