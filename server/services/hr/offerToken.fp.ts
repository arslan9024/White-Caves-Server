/**
 * offerToken.fp.ts — Pure FP Candidate Self-Service Token & Allowlist DTO (AEG-046 / AEG-051)
 */

import crypto from 'node:crypto';
import type { JobOfferPayload } from './jobOffer.types.js';
import { renderOfferLetterHtml } from './offerLetterTemplate.fp.js';

export const DEFAULT_ACCEPTANCE_TOKEN_TTL_DAYS = 14;

export function generateAcceptanceToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

export function computeTokenExpiry(
  now: Date = new Date(0),
  ttlDays = DEFAULT_ACCEPTANCE_TOKEN_TTL_DAYS
): Date {
  return new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
}

export function isAcceptanceTokenValid(
  expiresAt: Date | null | undefined,
  now: Date = new Date(0)
): boolean {
  if (!expiresAt) return false;
  return expiresAt.getTime() > now.getTime();
}

export function buildCandidateOfferPublicDto(offer: JobOfferPayload) {
  return {
    offerCode: offer.offerCode ?? 'OFFER',
    applicantFullName: offer.applicantFullName,
    companyName: offer.companyName,
    officeLocation: offer.officeLocation,
    positionTitle: offer.positionTitle,
    jobRole: offer.jobRole,
    hiringDepartmentCode: offer.hiringDepartmentCode,
    hiringDivisionCode: offer.hiringDivisionCode,
    workLocation: offer.workLocation,
    remunerationModel: offer.remunerationModel,
    commissionMode: offer.commissionMode,
    commissionSlabs: offer.commissionSlabs,
    probationMonths: offer.probationMonths,
    sponsorshipReviewMonths: offer.sponsorshipReviewMonths,
    annualLeaveRule: offer.annualLeaveRule,
    proposedJoiningDate: offer.proposedJoiningDate,
    workingSchedule: offer.workingSchedule,
    postProbationRewards: offer.postProbationRewards,
    status: offer.status,
    letterHtml: renderOfferLetterHtml(offer),
  };
}
