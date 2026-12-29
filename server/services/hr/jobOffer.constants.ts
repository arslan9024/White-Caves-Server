/**
 * jobOffer.constants.ts — Single Source of Truth Constants for HR Job Offers (AEG-042)
 */

import type {
  AnnualLeaveRule,
  CandidateTrack,
  WorkSupportPackage,
  WorkingSchedule,
} from './jobOffer.types.js';

export const DEFAULT_PROBATION_MONTHS = 6;
export const DEFAULT_CANDIDATE_TRACK: CandidateTrack = 'FRESHER';
export const DEFAULT_REQUIRED_DEALS_EXPERIENCED = 1;
export const DEFAULT_SPONSORSHIP_REVIEW_MONTHS = 12;
export const MIN_APPLICANT_VISA_COVERAGE_MONTHS = 12;

export const DEFAULT_RECRUITING_DEPARTMENT_CODE = 'DEPT-03';
export const DEFAULT_RECRUITING_DIVISION_CODE = 'DIV-03-1';
export const DEFAULT_HIRING_DEPARTMENT_CODE = 'DEPT-05';
export const DEFAULT_HIRING_DIVISION_CODE = 'DIV-05-2';
export const DEFAULT_WORK_LOCATION = 'Dubai, UAE';

export const DEFAULT_ANNUAL_LEAVE_RULE: AnnualLeaveRule = {
  daysAfter6Months: 15,
  daysAfter1Year: 30,
} as const;

export const DEFAULT_WORKING_SCHEDULE: WorkingSchedule = {
  weekdays: 'Mon - Fri: 9:30 AM - 6:30 PM',
  saturday: 'Sat: 9:30 AM - 2:30 PM',
  holiday: 'Sunday',
  flexibleForAgents: true,
} as const;

export const DEFAULT_WORK_SUPPORT: WorkSupportPackage = {
  secondaryPortals: ['Bayut', 'Dubizzle'],
  offplanMarketing: ['Marketing Videos', 'Social Media Ad Campaigns'],
  companySimProvided: true,
  workPermitSponsored: true,
  brokerCardSponsored: true,
} as const;

export const DEFAULT_POST_PROBATION_REWARDS: readonly string[] = [
  'Company VISA',
  'Medical Insurance',
] as const;

export const DEFAULT_REVIEW_CRITERIA: readonly string[] = [
  'Sales & Leasing Deals',
  'Dedication',
  'Professionalism',
  'Integrity',
  'Initiative',
  'Accountability',
  'Teamwork',
] as const;

export const FORBIDDEN_THIRD_PARTY_BRANDS: readonly string[] = [
  'REVORA Signature',
  'REVORA',
] as const;

export const SENIOR_TITLE_KEYWORDS: readonly string[] = [
  'director',
  'head of',
  'vp',
  'vice president',
  'chief',
  'executive',
] as const;

export interface DivisionSupervisorRoute {
  readonly departmentCode: string;
  readonly divisionCode: string;
  readonly directorId: string;
  readonly managerId: string;
  readonly assistantManagerId: string;
  readonly supervisorCode: string;
  readonly supervisorChain: string;
}

const buildChain = (
  directorId: string,
  managerId: string,
  assistantManagerId: string,
  supervisorCode: string
): string =>
  `MD-01 -> AI Zoe (COO) -> ${directorId} -> ${managerId} -> ${assistantManagerId} -> ${supervisorCode}`;

export const OFFER_DIVISION_ROUTING: Record<string, DivisionSupervisorRoute> = {
  TALENT_SOURCING: {
    departmentCode: 'DEPT-03',
    divisionCode: 'DIV-03-1',
    directorId: 'DIR-03',
    managerId: 'MGR-03-1',
    assistantManagerId: 'AMGR-03-1-01',
    supervisorCode: 'SUP-03-1-01-1',
    supervisorChain: buildChain('DIR-03', 'MGR-03-1', 'AMGR-03-1-01', 'SUP-03-1-01-1'),
  },
  RERA_LICENSING: {
    departmentCode: 'DEPT-03',
    divisionCode: 'DIV-03-2',
    directorId: 'DIR-03',
    managerId: 'MGR-03-2',
    assistantManagerId: 'AMGR-03-2-01',
    supervisorCode: 'SUP-03-2-01-1',
    supervisorChain: buildChain('DIR-03', 'MGR-03-2', 'AMGR-03-2-01', 'SUP-03-2-01-1'),
  },
  MERIT_KPI: {
    departmentCode: 'DEPT-03',
    divisionCode: 'DIV-03-3',
    directorId: 'DIR-03',
    managerId: 'MGR-03-3',
    assistantManagerId: 'AMGR-03-3-01',
    supervisorCode: 'SUP-03-3-01-1',
    supervisorChain: buildChain('DIR-03', 'MGR-03-3', 'AMGR-03-3-01', 'SUP-03-3-01-1'),
  },
  VISA_PRO: {
    departmentCode: 'DEPT-03',
    divisionCode: 'DIV-03-4',
    directorId: 'DIR-03',
    managerId: 'MGR-03-4',
    assistantManagerId: 'AMGR-03-4-01',
    supervisorCode: 'SUP-03-4-01-1',
    supervisorChain: buildChain('DIR-03', 'MGR-03-4', 'AMGR-03-4-01', 'SUP-03-4-01-1'),
  },
  MOHRE_LABOUR: {
    departmentCode: 'DEPT-03',
    divisionCode: 'DIV-03-5',
    directorId: 'DIR-03',
    managerId: 'MGR-03-5',
    assistantManagerId: 'AMGR-03-5-01',
    supervisorCode: 'SUP-03-5-01-1',
    supervisorChain: buildChain('DIR-03', 'MGR-03-5', 'AMGR-03-5-01', 'SUP-03-5-01-1'),
  },
  DLD_RERA_COMPLIANCE: {
    departmentCode: 'DEPT-11',
    divisionCode: 'DIV-11-1',
    directorId: 'DIR-11',
    managerId: 'MGR-11-1',
    assistantManagerId: 'AMGR-11-1-01',
    supervisorCode: 'SUP-11-1-01-1',
    supervisorChain: buildChain('DIR-11', 'MGR-11-1', 'AMGR-11-1-01', 'SUP-11-1-01-1'),
  },
  IT_COMPANY_SIM: {
    departmentCode: 'DEPT-04',
    divisionCode: 'DIV-04-1',
    directorId: 'DIR-04',
    managerId: 'MGR-04-1',
    assistantManagerId: 'AMGR-04-1-01',
    supervisorCode: 'SUP-04-1-01-1',
    supervisorChain: buildChain('DIR-04', 'MGR-04-1', 'AMGR-04-1-01', 'SUP-04-1-01-1'),
  },
} as const;
