/**
 * jobOfferMapper.fp.ts — Pure FP Prisma Record -> JobOfferPayload Mapper (AEG-042 / AEG-046)
 */

import type {
  CommissionCalculationMode,
  CommissionSlabTier,
} from '../../../shared/contracts/commissionSlab.fp.js';
import type {
  AnnualLeaveRule,
  JobOfferPayload,
  JobOfferStatus,
  RemunerationModel,
  WorkSupportPackage,
  WorkingSchedule,
} from './jobOffer.types.js';

export interface PrismaJobOfferRow {
  id: string;
  offerCode: string;
  candidateId: string | null;
  applicationId: string | null;
  applicantFullName: string;
  applicantEmail: string;
  applicantPhone: string;
  applicantVisaType: string | null;
  applicantVisaExpiry: Date | null;
  companyName: string;
  officeLocation: string;
  positionTitle: string;
  jobRole: string;
  hiringDepartmentCode: string;
  hiringDivisionCode: string;
  recruitingDivisionCode: string;
  workLocation: string;
  remunerationModel: string;
  basicSalaryAed: number | null;
  commissionMode: string;
  commissionSlabs: unknown;
  workSupport: unknown;
  probationMonths: number;
  candidateTrack?: 'EXPERIENCED' | 'FRESHER';
  requiredDealsInProbation?: number;
  sponsorshipReviewMonths: number;
  annualLeaveRule: unknown;
  proposedJoiningDate: Date;
  workingSchedule: unknown;
  postProbationRewards: string[];
  reviewCriteria: string[];
  status: string;
  customNotes: string | null;
}

export function mapJobOfferRowToPayload(record: PrismaJobOfferRow): JobOfferPayload {
  return {
    id: record.id,
    offerCode: record.offerCode,
    candidateId: record.candidateId,
    applicationId: record.applicationId,
    applicantFullName: record.applicantFullName,
    applicantEmail: record.applicantEmail,
    applicantPhone: record.applicantPhone,
    applicantVisaType: record.applicantVisaType,
    applicantVisaExpiry: record.applicantVisaExpiry
      ? record.applicantVisaExpiry.toISOString().slice(0, 10)
      : null,
    companyName: record.companyName,
    officeLocation: record.officeLocation,
    positionTitle: record.positionTitle,
    jobRole: record.jobRole,
    hiringDepartmentCode: record.hiringDepartmentCode,
    hiringDivisionCode: record.hiringDivisionCode,
    recruitingDivisionCode: record.recruitingDivisionCode,
    workLocation: record.workLocation,
    remunerationModel: record.remunerationModel as RemunerationModel,
    basicSalaryAed: record.basicSalaryAed,
    commissionMode: record.commissionMode as CommissionCalculationMode,
    commissionSlabs: record.commissionSlabs as CommissionSlabTier[],
    workSupport: record.workSupport as WorkSupportPackage,
    probationMonths: record.probationMonths,
    candidateTrack: record.candidateTrack ?? 'FRESHER',
    requiredDealsInProbation: record.requiredDealsInProbation ?? 1,
    sponsorshipReviewMonths: record.sponsorshipReviewMonths,
    annualLeaveRule: record.annualLeaveRule as AnnualLeaveRule,
    proposedJoiningDate: record.proposedJoiningDate.toISOString().slice(0, 10),
    workingSchedule: record.workingSchedule as WorkingSchedule,
    postProbationRewards: record.postProbationRewards,
    reviewCriteria: record.reviewCriteria,
    status: record.status as JobOfferStatus,
    customNotes: record.customNotes,
  };
}
