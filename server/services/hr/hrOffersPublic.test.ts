import { describe, it, expect } from 'vitest';
import { DEFAULT_COMMISSION_SLABS } from '../../../shared/contracts/commissionSlab.fp.js';
import { COMPANY_CONFIG } from '../../../shared/contracts/company.config.js';
import {
  DEFAULT_ANNUAL_LEAVE_RULE,
  DEFAULT_POST_PROBATION_REWARDS,
  DEFAULT_REVIEW_CRITERIA,
  DEFAULT_WORK_SUPPORT,
  DEFAULT_WORKING_SCHEDULE,
} from './jobOffer.constants.js';
import type { JobOfferPayload } from './jobOffer.types.js';
import {
  buildCandidateOfferPublicDto,
  computeTokenExpiry,
  generateAcceptanceToken,
  isAcceptanceTokenValid,
} from './offerToken.fp.js';

describe('offerToken.fp — Candidate Self-Service Token & Allowlist DTO', () => {
  it('generates URL-safe tokens and validates expiry', () => {
    const token = generateAcceptanceToken();
    expect(token.length).toBeGreaterThanOrEqual(24);

    const future = computeTokenExpiry(new Date('2027-01-01T00:00:00Z'), 14);
    expect(isAcceptanceTokenValid(future, new Date('2027-01-10T00:00:00Z'))).toBe(true);
    expect(isAcceptanceTokenValid(future, new Date('2027-01-20T00:00:00Z'))).toBe(false);
    expect(isAcceptanceTokenValid(null)).toBe(false);
  });

  it('projects only allowlisted fields and omits private PII (AEG-051)', () => {
    const offer: JobOfferPayload = {
      offerCode: 'WC-OFF-2027-001',
      applicantFullName: 'Layla Noor',
      applicantEmail: 'layla@private.com',
      applicantPhone: '+971501112222',
      companyName: COMPANY_CONFIG.NAME,
      officeLocation: COMPANY_CONFIG.OFFICE_ADDRESS,
      positionTitle: 'Property Consultant',
      jobRole: 'Off-Plan Sales',
      hiringDepartmentCode: 'DEPT-05',
      hiringDivisionCode: 'DIV-05-1',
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
      status: 'SENT',
      customNotes: 'Internal HR note',
    };

    const dto = buildCandidateOfferPublicDto(offer) as Record<string, unknown>;
    expect(dto.offerCode).toBe('WC-OFF-2027-001');
    expect(dto.applicantEmail).toBeUndefined();
    expect(dto.applicantPhone).toBeUndefined();
    expect(dto.customNotes).toBeUndefined();
    expect(String(dto.letterHtml)).toContain('Layla Noor');
  });
});
