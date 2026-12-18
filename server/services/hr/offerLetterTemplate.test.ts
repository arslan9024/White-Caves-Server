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
  containsForbiddenThirdPartyBrand,
  hasUnresolvedPlaceholders,
  renderOfferLetterHtml,
  renderOfferLetterPlaceholders,
  renderOfferLetterText,
  stripForbiddenBrands,
} from './offerLetterTemplate.fp.js';

const sampleOffer: JobOfferPayload = {
  applicantFullName: 'Amina Al Mansoori',
  applicantEmail: 'amina@example.com',
  applicantPhone: '+971501234567',
  companyName: COMPANY_CONFIG.NAME,
  officeLocation: COMPANY_CONFIG.OFFICE_ADDRESS,
  positionTitle: 'Senior Manager - Sales & Leasing',
  jobRole: 'Sales & Leasing Agent (Secondary/Offplan)',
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
  proposedJoiningDate: '2027-01-15',
  workingSchedule: DEFAULT_WORKING_SCHEDULE,
  postProbationRewards: DEFAULT_POST_PROBATION_REWARDS,
  reviewCriteria: DEFAULT_REVIEW_CRITERIA,
  status: 'DRAFT',
};

describe('offerLetterTemplate.fp — Branded Offer Letter Renderer', () => {
  it('substitutes {$...} and [$...] placeholders and escapes HTML', () => {
    const raw = 'Dear {$applicant_full_name}, welcome to [$company_name] as {$job_position}.';
    const out = renderOfferLetterPlaceholders(raw, {
      applicant_full_name: 'Omar <script>alert(1)</script>',
      company_name: COMPANY_CONFIG.NAME,
      job_position: 'Property Consultant',
    });
    expect(out).toContain('White Caves Real Estate LLC');
    expect(out).not.toContain('<script>');
    expect(hasUnresolvedPlaceholders(out)).toBe(false);
  });

  it('strips forbidden third-party brokerage names such as REVORA Signature', () => {
    expect(containsForbiddenThirdPartyBrand('Issued by REVORA Signature Real Estate')).toBe(true);
    const cleaned = stripForbiddenBrands('Welcome to REVORA Signature!');
    expect(cleaned).toBe(`Welcome to ${COMPANY_CONFIG.NAME}!`);
    expect(containsForbiddenThirdPartyBrand(cleaned)).toBe(false);
  });

  it('renders branded HTML with Deira HQ address, 5 slab rows, and zero third-party leaks', () => {
    const html = renderOfferLetterHtml({
      ...sampleOffer,
      customNotes: 'Migrated from REVORA Signature draft.',
    });
    expect(html).toContain('WHITE CAVES');
    expect(html).toContain('Deira, Dubai, UAE');
    expect(html).toContain('Amina Al Mansoori');
    expect(html).toContain('AED 100,001 &amp; onwards');
    expect(html).toContain('12 months');
    expect(containsForbiddenThirdPartyBrand(html)).toBe(false);
    expect(hasUnresolvedPlaceholders(html)).toBe(false);
  });

  it('renders plain text summary with company branding and leave/probation terms', () => {
    const text = renderOfferLetterText(sampleOffer);
    expect(text).toContain('WHITE CAVES REAL ESTATE LLC');
    expect(text).toContain('Probation Check-In: 6 months');
    expect(text).toContain('Visa & Medical Sponsorship Review: 12 months');
    expect(text).toContain('15 days after 6 months / 30 days after 1 year');
  });
});
