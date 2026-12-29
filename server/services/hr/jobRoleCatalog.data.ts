/**
 * jobRoleCatalog.data.ts — Canonical 6-Level × 12-Department Job Role Catalog (AEG-042)
 *
 * Separates leadership/senior roles (EXPERIENCED only, deal/KPI probation gate)
 * from entry/agent roles (EXPERIENCED deal gate OR FRESHER training gate).
 */

import type { CandidateTrack } from './jobOffer.types.js';

export type JobRoleLevel =
  | 'DIRECTOR'
  | 'MANAGER'
  | 'ASSISTANT_MANAGER'
  | 'SUPERVISOR'
  | 'TEAM_LEADER'
  | 'AGENT_SPECIALIST';

export interface JobRoleCatalogEntry {
  readonly code: string;
  readonly title: string;
  readonly level: JobRoleLevel;
  readonly departmentCode: string;
  readonly allowedTracks: readonly CandidateTrack[];
  readonly defaultProbationMonths: number;
  readonly requiredDealsInProbation: number;
}

export const JOB_ROLE_CATALOG: readonly JobRoleCatalogEntry[] = [
  // 1. Leadership & Management Roles (EXPERIENCED only)
  {
    code: 'DIR-DEPT',
    title: 'Department Director (Corporate Floor Head)',
    level: 'DIRECTOR',
    departmentCode: 'ALL',
    allowedTracks: ['EXPERIENCED'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 1,
  },
  {
    code: 'MGR-DIV',
    title: 'Division Manager',
    level: 'MANAGER',
    departmentCode: 'ALL',
    allowedTracks: ['EXPERIENCED'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 1,
  },
  {
    code: 'AMGR-UNIT',
    title: 'Assistant Manager (Unit Lead)',
    level: 'ASSISTANT_MANAGER',
    departmentCode: 'ALL',
    allowedTracks: ['EXPERIENCED'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 1,
  },
  {
    code: 'SUP-SQUAD',
    title: 'Operations / Squad Supervisor',
    level: 'SUPERVISOR',
    departmentCode: 'ALL',
    allowedTracks: ['EXPERIENCED'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 1,
  },
  {
    code: 'TL-SALES',
    title: 'Sales & Leasing Team Leader',
    level: 'TEAM_LEADER',
    departmentCode: 'DEPT-05',
    allowedTracks: ['EXPERIENCED'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 2,
  },
  // 2. Sales & Leasing Agent / Broker Roles
  {
    code: 'AGT-SENIOR',
    title: 'Senior Property Consultant (Secondary/Offplan)',
    level: 'AGENT_SPECIALIST',
    departmentCode: 'DEPT-05',
    allowedTracks: ['EXPERIENCED'],
    defaultProbationMonths: 3,
    requiredDealsInProbation: 1,
  },
  {
    code: 'AGT-SALES-LEASING',
    title: 'Sales & Leasing Agent (Secondary/Offplan)',
    level: 'AGENT_SPECIALIST',
    departmentCode: 'DEPT-05',
    allowedTracks: ['EXPERIENCED', 'FRESHER'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 1,
  },
  {
    code: 'AGT-LEASING',
    title: 'Leasing Consultant (Residential & Commercial)',
    level: 'AGENT_SPECIALIST',
    departmentCode: 'DEPT-06',
    allowedTracks: ['EXPERIENCED', 'FRESHER'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 1,
  },
  {
    code: 'AGT-TRAINEE',
    title: 'Fresher / Trainee Property Consultant',
    level: 'AGENT_SPECIALIST',
    departmentCode: 'DEPT-05',
    allowedTracks: ['FRESHER'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 0,
  },
  // 3. Corporate Floor Specialists (HR, Legal/RERA, Finance, IT, Marketing)
  {
    code: 'SPEC-HR',
    title: 'HR & Talent Acquisition Specialist',
    level: 'AGENT_SPECIALIST',
    departmentCode: 'DEPT-03',
    allowedTracks: ['EXPERIENCED', 'FRESHER'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 0,
  },
  {
    code: 'SPEC-RERA',
    title: 'RERA & DLD Compliance Officer',
    level: 'AGENT_SPECIALIST',
    departmentCode: 'DEPT-11',
    allowedTracks: ['EXPERIENCED'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 0,
  },
  {
    code: 'SPEC-FINANCE',
    title: 'Real Estate Accountant / Commission Analyst',
    level: 'AGENT_SPECIALIST',
    departmentCode: 'DEPT-02',
    allowedTracks: ['EXPERIENCED', 'FRESHER'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 0,
  },
  {
    code: 'SPEC-MARKETING',
    title: 'Digital Marketing & Portal Specialist',
    level: 'AGENT_SPECIALIST',
    departmentCode: 'DEPT-07',
    allowedTracks: ['EXPERIENCED', 'FRESHER'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 0,
  },
  {
    code: 'SPEC-IT',
    title: 'IT & CRM Systems Specialist',
    level: 'AGENT_SPECIALIST',
    departmentCode: 'DEPT-04',
    allowedTracks: ['EXPERIENCED', 'FRESHER'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 0,
  },
  // 4. Remaining Corporate Floor Specialists (DEPT-01, DEPT-08, DEPT-09, DEPT-10, DEPT-12)
  {
    code: 'SPEC-CX',
    title: 'Customer Experience & VIP Concierge Specialist',
    level: 'AGENT_SPECIALIST',
    departmentCode: 'DEPT-01',
    allowedTracks: ['EXPERIENCED', 'FRESHER'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 0,
  },
  {
    code: 'SPEC-PM',
    title: 'Property Management & Handover Coordinator',
    level: 'AGENT_SPECIALIST',
    departmentCode: 'DEPT-08',
    allowedTracks: ['EXPERIENCED', 'FRESHER'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 0,
  },
  {
    code: 'SPEC-INV',
    title: 'Investment & Portfolio Advisory Analyst',
    level: 'AGENT_SPECIALIST',
    departmentCode: 'DEPT-09',
    allowedTracks: ['EXPERIENCED'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 1,
  },
  {
    code: 'SPEC-OPS',
    title: 'Business Operations & Admin Coordinator',
    level: 'AGENT_SPECIALIST',
    departmentCode: 'DEPT-10',
    allowedTracks: ['EXPERIENCED', 'FRESHER'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 0,
  },
  {
    code: 'SPEC-EXEC',
    title: 'Executive Office & MD Coordinator',
    level: 'AGENT_SPECIALIST',
    departmentCode: 'DEPT-12',
    allowedTracks: ['EXPERIENCED'],
    defaultProbationMonths: 6,
    requiredDealsInProbation: 0,
  },
] as const;
