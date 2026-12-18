/**
 * offerLifecycle.fp.ts — Pure FP Lifecycle State Machine & Eligibility Rules (AEG-046)
 */

import {
  DEFAULT_COMMISSION_SLABS,
  slabsDifferFromDefault,
  type CommissionSlabTier,
} from '../../../shared/contracts/commissionSlab.fp.js';
import {
  MIN_APPLICANT_VISA_COVERAGE_MONTHS,
  SENIOR_TITLE_KEYWORDS,
} from './jobOffer.constants.js';
import type {
  ApprovalRequirementResult,
  JobOfferStatus,
  OfferTransitionAction,
  RemunerationModel,
  VisaEligibilityResult,
} from './jobOffer.types.js';

export const ALLOWED_OFFER_TRANSITIONS: Record<JobOfferStatus, readonly JobOfferStatus[]> = {
  DRAFT: ['PENDING_APPROVAL', 'SENT', 'WITHDRAWN'],
  PENDING_APPROVAL: ['APPROVED', 'DRAFT', 'DECLINED', 'WITHDRAWN'],
  APPROVED: ['SENT', 'DRAFT', 'WITHDRAWN'],
  SENT: ['ACCEPTED', 'DECLINED', 'EXPIRED', 'WITHDRAWN'],
  ACCEPTED: [],
  DECLINED: ['DRAFT'],
  EXPIRED: ['DRAFT'],
  WITHDRAWN: [],
} as const;

export const ACTION_TO_TARGET_STATUS: Record<OfferTransitionAction, JobOfferStatus> = {
  SUBMIT_FOR_APPROVAL: 'PENDING_APPROVAL',
  APPROVE: 'APPROVED',
  SEND: 'SENT',
  ACCEPT: 'ACCEPTED',
  DECLINE: 'DECLINED',
  EXPIRE: 'EXPIRED',
  WITHDRAW: 'WITHDRAWN',
  RETURN_TO_DRAFT: 'DRAFT',
} as const;

export function canTransitionOfferStatus(
  from: JobOfferStatus,
  to: JobOfferStatus
): boolean {
  return (ALLOWED_OFFER_TRANSITIONS[from] ?? []).includes(to);
}

export function resolveTransitionTarget(
  from: JobOfferStatus,
  action: OfferTransitionAction
): { allowed: boolean; targetStatus: JobOfferStatus; reason?: string } {
  const targetStatus = ACTION_TO_TARGET_STATUS[action];
  if (!canTransitionOfferStatus(from, targetStatus)) {
    return {
      allowed: false,
      targetStatus,
      reason: `Cannot transition job offer from ${from} to ${targetStatus} via ${action}.`,
    };
  }
  return { allowed: true, targetStatus };
}

export function calculateVisaCoverageMonths(
  joiningDateIso: string,
  visaExpiryIso: string | null | undefined
): number {
  if (!visaExpiryIso) return 0;
  const join = new Date(joiningDateIso);
  const expiry = new Date(visaExpiryIso);
  if (Number.isNaN(join.getTime()) || Number.isNaN(expiry.getTime())) return 0;
  const diffMs = expiry.getTime() - join.getTime();
  if (diffMs <= 0) return 0;
  const avgMonthMs = 30.4375 * 24 * 60 * 60 * 1000;
  return Math.round((diffMs / avgMonthMs) * 10) / 10;
}

export function evaluateVisaEligibility(
  joiningDateIso: string,
  visaExpiryIso: string | null | undefined,
  minRequiredMonths = MIN_APPLICANT_VISA_COVERAGE_MONTHS
): VisaEligibilityResult {
  const coverageMonths = calculateVisaCoverageMonths(joiningDateIso, visaExpiryIso);
  if (!visaExpiryIso) {
    return {
      eligible: false,
      coverageMonths: 0,
      minRequiredMonths,
      warning: `Applicant visa expiry date is missing; minimum ${minRequiredMonths} months validity from joining date is required (or MD approval override).`,
    };
  }
  if (coverageMonths < minRequiredMonths) {
    return {
      eligible: false,
      coverageMonths,
      minRequiredMonths,
      warning: `Applicant visa covers ${coverageMonths} months from joining date (minimum ${minRequiredMonths} months required before sponsorship review; requires MD approval override).`,
    };
  }
  return {
    eligible: true,
    coverageMonths,
    minRequiredMonths,
    warning: null,
  };
}

export function requiresManagementApproval(input: {
  readonly commissionSlabs: readonly CommissionSlabTier[];
  readonly remunerationModel: RemunerationModel;
  readonly positionTitle: string;
  readonly proposedJoiningDate: string;
  readonly applicantVisaExpiry?: string | null;
}): ApprovalRequirementResult {
  const reasons: string[] = [];

  if (slabsDifferFromDefault(input.commissionSlabs, DEFAULT_COMMISSION_SLABS)) {
    reasons.push('Non-standard commission slab structure differs from brokerage default preset.');
  }
  if (input.remunerationModel === 'BASIC_PLUS_COMMISSION') {
    reasons.push('Basic salary + commission remuneration requires executive sign-off.');
  }
  const lowerTitle = input.positionTitle.toLowerCase();
  if (SENIOR_TITLE_KEYWORDS.some((kw) => lowerTitle.includes(kw))) {
    reasons.push(`Senior leadership title (${input.positionTitle}) requires executive sign-off.`);
  }
  const visa = evaluateVisaEligibility(input.proposedJoiningDate, input.applicantVisaExpiry);
  if (!visa.eligible && visa.warning) {
    reasons.push(visa.warning);
  }

  return { required: reasons.length > 0, reasons };
}
