/**
 * jobOffer.types.ts — Domain Types for Floor 3 HR Job Offer Engine (AEG-042)
 */

import type {
  CommissionCalculationMode,
  CommissionSlabTier,
} from '../../../shared/contracts/commissionSlab.fp.js';

export type JobOfferStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'SENT'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'WITHDRAWN';

export type RemunerationModel = 'COMMISSION_ONLY' | 'BASIC_PLUS_COMMISSION';

export type CandidateTrack = 'EXPERIENCED' | 'FRESHER';

export type OfferTransitionAction =
  | 'SUBMIT_FOR_APPROVAL'
  | 'APPROVE'
  | 'SEND'
  | 'ACCEPT'
  | 'DECLINE'
  | 'EXPIRE'
  | 'WITHDRAW'
  | 'RETURN_TO_DRAFT';

export interface WorkSupportPackage {
  readonly secondaryPortals: readonly string[];
  readonly offplanMarketing: readonly string[];
  readonly companySimProvided: boolean;
  readonly workPermitSponsored: boolean;
  readonly brokerCardSponsored: boolean;
}

export interface AnnualLeaveRule {
  readonly daysAfter6Months: number;
  readonly daysAfter1Year: number;
}

export interface WorkingSchedule {
  readonly weekdays: string;
  readonly saturday: string;
  readonly holiday: string;
  readonly flexibleForAgents: boolean;
}

export interface JobOfferPayload {
  readonly id?: string;
  readonly offerCode?: string;
  readonly candidateId?: string | null;
  readonly applicationId?: string | null;
  readonly applicantFullName: string;
  readonly applicantEmail: string;
  readonly applicantPhone: string;
  readonly applicantVisaType?: string | null;
  readonly applicantVisaExpiry?: string | null; // ISO date
  readonly companyName: string;
  readonly officeLocation: string;
  readonly positionTitle: string;
  readonly jobRole: string;
  readonly hiringDepartmentCode: string; // e.g. 'DEPT-05' (Sales) or 'DEPT-06' (Leasing)
  readonly hiringDivisionCode: string; // e.g. 'DIV-05-1', 'DIV-05-2', 'DIV-06-3'
  readonly recruitingDivisionCode: string; // default 'DIV-03-1'
  readonly workLocation: string;
  readonly remunerationModel: RemunerationModel;
  readonly basicSalaryAed?: number | null;
  readonly commissionMode: CommissionCalculationMode;
  readonly commissionSlabs: readonly CommissionSlabTier[];
  readonly workSupport: WorkSupportPackage;
  readonly probationMonths: number; // default 6
  readonly candidateTrack?: CandidateTrack; // EXPERIENCED (deal gate) | FRESHER (training gate)
  readonly requiredDealsInProbation?: number; // default 1 for EXPERIENCED
  readonly sponsorshipReviewMonths: number; // default 12
  readonly annualLeaveRule: AnnualLeaveRule;
  readonly proposedJoiningDate: string; // ISO date
  readonly workingSchedule: WorkingSchedule;
  readonly postProbationRewards: readonly string[];
  readonly reviewCriteria: readonly string[];
  readonly status: JobOfferStatus;
  readonly customNotes?: string | null;
}

export interface VisaEligibilityResult {
  readonly eligible: boolean;
  readonly coverageMonths: number;
  readonly minRequiredMonths: number;
  readonly warning: string | null;
}

export interface ApprovalRequirementResult {
  readonly required: boolean;
  readonly reasons: readonly string[];
}

export interface OnboardingTaskSpec {
  readonly taskCodeSuffix: string;
  readonly title: string;
  readonly category: 'HR' | 'COMPLIANCE' | 'IT' | 'PERFORMANCE';
  readonly priority: 'HIGH' | 'CRITICAL' | 'STANDARD';
  readonly action: string;
  readonly departmentCode: string;
  readonly divisionCode: string;
  readonly supervisorCode: string;
  readonly supervisorChain: string;
  readonly statutoryAuthority: string;
  readonly dueDateIso: string;
}
