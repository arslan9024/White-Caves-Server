import { describe, it, expect } from 'vitest';
import { DEFAULT_COMMISSION_SLABS } from '../../../shared/contracts/commissionSlab.fp.js';
import { COMPANY_CONFIG } from '../../../shared/contracts/company.config.js';
import { maskEmailContact } from '../../middleware/privacySanitizer.fp.js';
import {
  DEFAULT_ANNUAL_LEAVE_RULE,
  DEFAULT_POST_PROBATION_REWARDS,
  DEFAULT_REVIEW_CRITERIA,
  DEFAULT_WORK_SUPPORT,
  DEFAULT_WORKING_SCHEDULE,
} from './jobOffer.constants.js';
import type { JobOfferPayload } from './jobOffer.types.js';
import {
  evaluateVisaEligibility,
  requiresManagementApproval,
  resolveTransitionTarget,
} from './offerLifecycle.fp.js';
import { buildAcceptedOfferTaskPlan } from './onboardingTaskPlan.fp.js';

describe('offerLifecycle.fp & onboardingTaskPlan.fp', () => {
  it('enforces valid lifecycle transitions', () => {
    expect(resolveTransitionTarget('DRAFT', 'SUBMIT_FOR_APPROVAL').allowed).toBe(true);
    expect(resolveTransitionTarget('DRAFT', 'ACCEPT').allowed).toBe(false);
    expect(resolveTransitionTarget('SENT', 'ACCEPT').allowed).toBe(true);
    expect(resolveTransitionTarget('ACCEPTED', 'DECLINE').allowed).toBe(false);
  });

  it('validates 12-month applicant visa coverage from joining date', () => {
    const ok = evaluateVisaEligibility('2027-01-01', '2028-02-01');
    expect(ok.eligible).toBe(true);
    expect(ok.coverageMonths).toBeGreaterThanOrEqual(12);

    const short = evaluateVisaEligibility('2027-01-01', '2027-07-01');
    expect(short.eligible).toBe(false);
    expect(short.warning).toContain('minimum 12 months');
  });

  it('flags non-standard slabs or short visa for management approval', () => {
    const standard = requiresManagementApproval({
      commissionSlabs: DEFAULT_COMMISSION_SLABS,
      remunerationModel: 'COMMISSION_ONLY',
      positionTitle: 'Property Consultant',
      proposedJoiningDate: '2027-01-01',
      applicantVisaExpiry: '2028-03-01',
    });
    expect(standard.required).toBe(false);

    const nonStandard = requiresManagementApproval({
      commissionSlabs: [{ minAed: 1, maxAed: null, agentSharePercent: 75 }],
      remunerationModel: 'BASIC_PLUS_COMMISSION',
      positionTitle: 'Sales Director',
      proposedJoiningDate: '2027-01-01',
      applicantVisaExpiry: '2027-06-01',
    });
    expect(nonStandard.required).toBe(true);
    expect(nonStandard.reasons.length).toBe(4);
  });

  it('builds cross-floor onboarding tasks with canonical supervisor chains', () => {
    const offer: JobOfferPayload = {
      applicantFullName: 'Tariq Hassan',
      applicantEmail: 'tariq@example.com',
      applicantPhone: '+971509876543',
      companyName: COMPANY_CONFIG.NAME,
      officeLocation: COMPANY_CONFIG.OFFICE_ADDRESS,
      positionTitle: 'Sales Consultant',
      jobRole: 'Secondary Sales',
      hiringDepartmentCode: 'DEPT-05',
      hiringDivisionCode: 'DIV-05-2',
      recruitingDivisionCode: 'DIV-03-1',
      workLocation: 'Dubai, UAE',
      remunerationModel: 'COMMISSION_ONLY',
      commissionMode: 'PROGRESSIVE',
      commissionSlabs: DEFAULT_COMMISSION_SLABS,
      workSupport: DEFAULT_WORK_SUPPORT,
      probationMonths: 6,
      sponsorshipReviewMonths: 12,
      annualLeaveRule: DEFAULT_ANNUAL_LEAVE_RULE,
      proposedJoiningDate: '2027-02-01',
      workingSchedule: DEFAULT_WORKING_SCHEDULE,
      postProbationRewards: DEFAULT_POST_PROBATION_REWARDS,
      reviewCriteria: DEFAULT_REVIEW_CRITERIA,
      status: 'ACCEPTED',
    };

    const plan = buildAcceptedOfferTaskPlan(offer);
    expect(plan.length).toBe(7);
    expect(plan.some((t) => t.departmentCode === 'DEPT-03' && t.divisionCode === 'DIV-03-5')).toBe(true);
    expect(plan.some((t) => t.departmentCode === 'DEPT-11' && t.divisionCode === 'DIV-11-1')).toBe(true);
    expect(plan.some((t) => t.departmentCode === 'DEPT-04' && t.divisionCode === 'DIV-04-1')).toBe(true);
    expect(plan.every((t) => t.supervisorChain.startsWith('MD-01 -> AI Zoe (COO) -> '))).toBe(true);
  });

  it('masks applicant email addresses under AEG-043-P', () => {
    expect(maskEmailContact('amina.mansoori@whitecaves.com')).toBe('am***@whitecaves.com');
    expect(maskEmailContact('a@b.com')).toBe('a***@b.com');
  });
});
