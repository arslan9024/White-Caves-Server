/**
 * @file shared/domain/whiteCavesSharedDagTree.ts
 * @description Level-indexed Shared-Node Tree (DAG) for White Caves Real Estate LLC.
 * @compliance AEG-042 (< 350 lines), AEG-043-P (Privacy Masking), AEG-046 (Hybrid OOP/FP)
 */

import { FLOOR_6_SUPERVISORS } from '../contracts/salesActivity.constants';

export const GRAPH_KEYS = {
  i: 'id',
  l: 'level',
  n: 'nodeName',
  t: 'nodeType',
  s: 'isSharedNode',
  p: 'parentIds',
  c: 'childIds',
} as const;

export type NodeType =
  | 'ROOT'
  | 'TOWER_BRANCH'
  | 'SHARED_SHELL'
  | 'SHARED_CORE'
  | 'SHARED_DEPT'
  | 'WORKFORCE_LEAF'
  | 'OPERATIONAL_LEAF';

export interface WhiteCavesGraphNode {
  readonly i: string;
  readonly l: 0 | 1 | 2 | 3 | 4 | 5;
  readonly n: string;
  readonly t: NodeType;
  readonly s: boolean;
  readonly p: readonly string[];
  readonly c: readonly string[];
}

export const TWELVE_SHARED_DEPARTMENTS = [
  { id: 'DEPT_01', floor: 1, name: 'Customer Experience, Concierge & Hospitality' },
  { id: 'DEPT_02', floor: 2, name: 'Marketing, Branding & Digital Acquisition' },
  { id: 'DEPT_03', floor: 3, name: 'Human Resources, Performance & Recruiting' },
  { id: 'DEPT_04', floor: 4, name: 'Property Management & Tenant Relations' },
  { id: 'DEPT_05', floor: 5, name: 'IT, Software Engineering & AI Systems' },
  { id: 'DEPT_06', floor: 6, name: 'Sales (Leasing & Buying/Selling: Off-Plan Primary | Secondary Resale)' },
  { id: 'DEPT_07', floor: 7, name: 'Property Inventory & Hunter Network' },
  { id: 'DEPT_08', floor: 8, name: 'Corporate Services & Administration' },
  { id: 'DEPT_09', floor: 9, name: 'Research, Analytics & Market Intelligence' },
  { id: 'DEPT_10', floor: 10, name: 'Accounting, Finance & Tax' },
  { id: 'DEPT_11', floor: 11, name: 'Legal, Compliance & Audit' },
  { id: 'DEPT_12', floor: 12, name: 'Executive, Governance & Strategy' },
] as const;

export const FLOOR_6_SALES_ACTIVITY_SPLIT = {
  leasing: FLOOR_6_SUPERVISORS.LEASING,
  offPlanPrimary: FLOOR_6_SUPERVISORS.OFF_PLAN_PRIMARY,
  secondaryResale: FLOOR_6_SUPERVISORS.SECONDARY_RESALE,
} as const;

export function buildWhiteCavesSharedGraph(): WhiteCavesGraphNode[] {
  const deptIds = TWELVE_SHARED_DEPARTMENTS.map(d => d.id);

  const coreNodes: WhiteCavesGraphNode[] = [
    // LEVEL 0: ROOT COMMAND (Founder & Managing Director)
    {
      i: 'WHITE_CAVES',
      l: 0,
      n: 'WhiteCaves | Founder & MD: Arslan Malik (DET 1388443 | RERA 44483)',
      t: 'ROOT',
      s: false,
      p: [],
      c: ['THE_HUB', 'AICC_SANCTUM'],
    },

    // LEVEL 1A: HUMAN TOWER COMMANDED BY MD (FLOOR 13)
    {
      i: 'THE_HUB',
      l: 1,
      n: 'TheHub (13-Floor Human HQ | Command: MD Arslan Malik - Floor 13)',
      t: 'TOWER_BRANCH',
      s: false,
      p: ['WHITE_CAVES'],
      c: ['FLOOR_13_MD_OFFICE', 'CORPORATE_SHELL', 'LEAF_HUMAN_STAFF'],
    },

    // LEVEL 1B: AI TOWER COMMANDED BY ZOE (REPORTING TO MD)
    {
      i: 'AICC_SANCTUM',
      l: 1,
      n: 'AICCSanctum (AI Tower | In-Charge: Zoe -> Reports to MD)',
      t: 'TOWER_BRANCH',
      s: false,
      p: ['WHITE_CAVES'],
      c: ['CORPORATE_SHELL', 'LEAF_AI_STAFF'],
    },

    // LEVEL 2: EXCLUSIVE FLOOR 13 MD OFFICE + SHARED CORPORATE SHELL
    {
      i: 'FLOOR_13_MD_OFFICE',
      l: 2,
      n: 'Floor 13: Managing Director Executive Office (Arslan Malik)',
      t: 'WORKFORCE_LEAF',
      s: false,
      p: ['THE_HUB'],
      c: [],
    },
    {
      i: 'CORPORATE_SHELL',
      l: 2,
      n: 'CorporateShell (Shared 13-Floor Blueprint)',
      t: 'SHARED_SHELL',
      s: true,
      p: ['THE_HUB', 'AICC_SANCTUM'],
      c: ['DEPARTMENTS_HUB', 'USER_ROLES', 'JOB_ROLES', 'JOB_DUTIES'],
    },

    // LEVEL 3: SHARED CORE & DEPARTMENT CONTAINER
    {
      i: 'DEPARTMENTS_HUB',
      l: 3,
      n: 'Departments (12 Shared Core Departments)',
      t: 'SHARED_CORE',
      s: true,
      p: ['CORPORATE_SHELL'],
      c: deptIds,
    },
    {
      i: 'USER_ROLES',
      l: 3,
      n: 'UserRoles (RBAC: Admin, Employee, Hunter, Client)',
      t: 'SHARED_CORE',
      s: true,
      p: ['CORPORATE_SHELL'],
      c: [],
    },
    {
      i: 'JOB_ROLES',
      l: 3,
      n: 'JobRoles (Tiers 0-4: MD/Zoe -> Director -> Mgr -> Asst -> Sup)',
      t: 'SHARED_CORE',
      s: true,
      p: ['CORPORATE_SHELL'],
      c: [],
    },
    {
      i: 'JOB_DUTIES',
      l: 3,
      n: 'JobDuties (RUP Atomic Duties)',
      t: 'SHARED_CORE',
      s: true,
      p: ['CORPORATE_SHELL'],
      c: [],
    },
  ];

  // LEVEL 4: THE 12 SHARED DEPARTMENTS
  const departmentNodes: WhiteCavesGraphNode[] = TWELVE_SHARED_DEPARTMENTS.map(dept => ({
    i: dept.id,
    l: 4,
    n: `F${String(dept.floor).padStart(2, '0')}: ${dept.name}`,
    t: 'SHARED_DEPT',
    s: true,
    p: ['DEPARTMENTS_HUB'],
    c: ['LEAF_HUMAN_STAFF', 'LEAF_AI_STAFF', 'LEAF_OPERATIONAL_OBJECTS'],
  }));

  // LEVEL 5: TERMINAL LEAVES (Workforce & Real Estate Domain Objects)
  const leafNodes: WhiteCavesGraphNode[] = [
    {
      i: 'LEAF_HUMAN_STAFF',
      l: 5,
      n: 'HumanEmployees (Any Gender | RERA Brokers & Staff)',
      t: 'WORKFORCE_LEAF',
      s: false,
      p: ['THE_HUB', ...deptIds],
      c: [],
    },
    {
      i: 'LEAF_AI_STAFF',
      l: 5,
      n: 'AIEmployees (Zoe + Female Personas: Dina, Yamina, Nina, Linda, Diana)',
      t: 'WORKFORCE_LEAF',
      s: false,
      p: ['AICC_SANCTUM', ...deptIds],
      c: [],
    },
    {
      i: 'LEAF_OPERATIONAL_OBJECTS',
      l: 5,
      n: 'Domain Objects (Tasks -> Properties -> Leads -> Clients -> Deals)',
      t: 'OPERATIONAL_LEAF',
      s: true,
      p: deptIds,
      c: [],
    },
  ];

  return [...coreNodes, ...departmentNodes, ...leafNodes];
}

export function exportSharedGraphToMermaid(nodes = buildWhiteCavesSharedGraph()): string {
  const lines: string[] = [
    'flowchart TD',
    '  classDef root fill:#0F172A,stroke:#E31E24,stroke-width:3px,color:#FFFFFF;',
    '  classDef tower fill:#1E293B,stroke:#38BDF8,stroke-width:2px,color:#FFFFFF;',
    '  classDef shared fill:#FEF2F2,stroke:#E31E24,stroke-width:2px,color:#0F172A;',
    '  classDef leaf fill:#F8FAFC,stroke:#64748B,stroke-width:1px,color:#0F172A;',
  ];

  for (const node of nodes) {
    const safeLabel = `L${node.l} | ${node.n}`.replace(/"/g, "'");
    lines.push(`  ${node.i}["${safeLabel}"]`);
    const styleClass =
      node.t === 'ROOT' ? 'root' : node.t === 'TOWER_BRANCH' ? 'tower' : node.s ? 'shared' : 'leaf';
    lines.push(`  class ${node.i} ${styleClass};`);
  }

  for (const node of nodes) {
    for (const childId of node.c) {
      const edge = node.s ? '-. shared .->' : '-->';
      lines.push(`  ${node.i} ${edge} ${childId}`);
    }
  }

  return lines.join('\n');
}
