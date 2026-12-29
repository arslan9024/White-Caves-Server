/**
 * onboardingTaskPlan.fp.ts — Pure FP Cross-Floor Onboarding Task Generator (AEG-046)
 *
 * Builds the deterministic TMS TaskNodeRecord plan when an offer transitions to ACCEPTED,
 * attaching canonical TURING-SUPERVISOR-CHAIN-019 supervisor chains across:
 *   - DEPT-03 / DIV-03-5 (MoHRE Labour: Appointment Letter & Labour Contract)
 *   - DEPT-03 / DIV-03-4 (Visa & PRO: Work Permit)
 *   - DEPT-03 / DIV-03-2 (RERA Licensing: Broker Card BRN)
 *   - DEPT-11 / DIV-11-1 (Legal & Compliance: DLD/RERA Broker Card Verification)
 *   - DEPT-04 / DIV-04-1 (Technology: Company SIM Issuance, when included)
 *   - DEPT-03 / DIV-03-3 (Merit & KPI: 6-Month Probation Check-In + 12-Month Sponsorship Review)
 */

import {
  DEFAULT_CANDIDATE_TRACK,
  DEFAULT_REQUIRED_DEALS_EXPERIENCED,
  OFFER_DIVISION_ROUTING,
} from './jobOffer.constants.js';
import type { JobOfferPayload, OnboardingTaskSpec } from './jobOffer.types.js';

function addDaysIso(baseIso: string, days: number): string {
  const d = new Date(baseIso);
  if (Number.isNaN(d.getTime())) return new Date(0).toISOString();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

function addMonthsIso(baseIso: string, months: number): string {
  const d = new Date(baseIso);
  if (Number.isNaN(d.getTime())) return new Date(0).toISOString();
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString();
}

export function buildAcceptedOfferTaskPlan(offer: JobOfferPayload): readonly OnboardingTaskSpec[] {
  const joinIso = offer.proposedJoiningDate;
  const candidateLabel = offer.applicantFullName;
  const positionLabel = `${offer.positionTitle} (${offer.hiringDepartmentCode}/${offer.hiringDivisionCode})`;

  const tasks: OnboardingTaskSpec[] = [
    {
      taskCodeSuffix: 'APPT-MOHRE',
      title: `Issue Formal Appointment Letter & MOHRE Labour Contract — ${candidateLabel}`,
      category: 'HR',
      priority: 'CRITICAL',
      action: `Prepare and issue formal Appointment Letter and MOHRE Labour Contract for ${candidateLabel} joining as ${positionLabel}.`,
      departmentCode: OFFER_DIVISION_ROUTING.MOHRE_LABOUR.departmentCode,
      divisionCode: OFFER_DIVISION_ROUTING.MOHRE_LABOUR.divisionCode,
      supervisorCode: OFFER_DIVISION_ROUTING.MOHRE_LABOUR.supervisorCode,
      supervisorChain: OFFER_DIVISION_ROUTING.MOHRE_LABOUR.supervisorChain,
      statutoryAuthority: 'MOHRE',
      dueDateIso: addDaysIso(joinIso, -7),
    },
  ];

  if (offer.workSupport.workPermitSponsored) {
    tasks.push({
      taskCodeSuffix: 'WORK-PERMIT',
      title: `Process MOHRE Work Permit — ${candidateLabel}`,
      category: 'HR',
      priority: 'CRITICAL',
      action: `Submit MOHRE Work Permit application for ${candidateLabel} (${positionLabel}).`,
      departmentCode: OFFER_DIVISION_ROUTING.VISA_PRO.departmentCode,
      divisionCode: OFFER_DIVISION_ROUTING.VISA_PRO.divisionCode,
      supervisorCode: OFFER_DIVISION_ROUTING.VISA_PRO.supervisorCode,
      supervisorChain: OFFER_DIVISION_ROUTING.VISA_PRO.supervisorChain,
      statutoryAuthority: 'MOHRE / ICP',
      dueDateIso: addDaysIso(joinIso, -5),
    });
  }

  if (offer.workSupport.brokerCardSponsored) {
    tasks.push(
      {
        taskCodeSuffix: 'RERA-BRN',
        title: `Initiate RERA Broker Card (BRN) Accreditation — ${candidateLabel}`,
        category: 'HR',
        priority: 'HIGH',
        action: `Register ${candidateLabel} for RERA Broker Card accreditation under White Caves ORN.`,
        departmentCode: OFFER_DIVISION_ROUTING.RERA_LICENSING.departmentCode,
        divisionCode: OFFER_DIVISION_ROUTING.RERA_LICENSING.divisionCode,
        supervisorCode: OFFER_DIVISION_ROUTING.RERA_LICENSING.supervisorCode,
        supervisorChain: OFFER_DIVISION_ROUTING.RERA_LICENSING.supervisorChain,
        statutoryAuthority: 'DLD / RERA',
        dueDateIso: addDaysIso(joinIso, 7),
      },
      {
        taskCodeSuffix: 'DLD-COMPLIANCE',
        title: `Verify DLD/RERA Broker Card Compliance — ${candidateLabel}`,
        category: 'COMPLIANCE',
        priority: 'HIGH',
        action: `Audit RERA Broker Card & Trakheesi compliance for ${candidateLabel} (${positionLabel}).`,
        departmentCode: OFFER_DIVISION_ROUTING.DLD_RERA_COMPLIANCE.departmentCode,
        divisionCode: OFFER_DIVISION_ROUTING.DLD_RERA_COMPLIANCE.divisionCode,
        supervisorCode: OFFER_DIVISION_ROUTING.DLD_RERA_COMPLIANCE.supervisorCode,
        supervisorChain: OFFER_DIVISION_ROUTING.DLD_RERA_COMPLIANCE.supervisorChain,
        statutoryAuthority: 'DLD / RERA',
        dueDateIso: addDaysIso(joinIso, 14),
      }
    );
  }

  if (offer.workSupport.companySimProvided) {
    tasks.push({
      taskCodeSuffix: 'COMPANY-SIM',
      title: `Provision Company SIM Card — ${candidateLabel}`,
      category: 'IT',
      priority: 'STANDARD',
      action: `Assign and activate corporate SIM line for ${candidateLabel} before joining date ${joinIso}.`,
      departmentCode: OFFER_DIVISION_ROUTING.IT_COMPANY_SIM.departmentCode,
      divisionCode: OFFER_DIVISION_ROUTING.IT_COMPANY_SIM.divisionCode,
      supervisorCode: OFFER_DIVISION_ROUTING.IT_COMPANY_SIM.supervisorCode,
      supervisorChain: OFFER_DIVISION_ROUTING.IT_COMPANY_SIM.supervisorChain,
      statutoryAuthority: 'IT Governance',
      dueDateIso: addDaysIso(joinIso, -2),
    });
  }

  const track = offer.candidateTrack ?? DEFAULT_CANDIDATE_TRACK;
  const requiredDeals = offer.requiredDealsInProbation ?? DEFAULT_REQUIRED_DEALS_EXPERIENCED;
  const criteriaSummary = offer.reviewCriteria.join(', ');

  if (track === 'EXPERIENCED') {
    tasks.push({
      taskCodeSuffix: 'EXPERIENCED-DEAL-GATE',
      title: `Verify ${requiredDeals} Closed Deal(s) in Probation — ${candidateLabel}`,
      category: 'PERFORMANCE',
      priority: 'CRITICAL',
      action: `EXPERIENCED track gate: ${candidateLabel} must close at least ${requiredDeals} verified deal(s) within ${offer.probationMonths} months.`,
      departmentCode: OFFER_DIVISION_ROUTING.MERIT_KPI.departmentCode,
      divisionCode: OFFER_DIVISION_ROUTING.MERIT_KPI.divisionCode,
      supervisorCode: OFFER_DIVISION_ROUTING.MERIT_KPI.supervisorCode,
      supervisorChain: OFFER_DIVISION_ROUTING.MERIT_KPI.supervisorChain,
      statutoryAuthority: 'HR / MD Governance',
      dueDateIso: addMonthsIso(joinIso, offer.probationMonths),
    });
  } else {
    tasks.push({
      taskCodeSuffix: 'FRESHER-TRAINING-GATE',
      title: `Complete Mandatory Fresher Training Program — ${candidateLabel}`,
      category: 'HR',
      priority: 'CRITICAL',
      action: `FRESHER track gate: ${candidateLabel} must complete all mandatory onboarding training modules before independent deal allocation.`,
      departmentCode: OFFER_DIVISION_ROUTING.MERIT_KPI.departmentCode,
      divisionCode: OFFER_DIVISION_ROUTING.MERIT_KPI.divisionCode,
      supervisorCode: OFFER_DIVISION_ROUTING.MERIT_KPI.supervisorCode,
      supervisorChain: OFFER_DIVISION_ROUTING.MERIT_KPI.supervisorChain,
      statutoryAuthority: 'HR / Training Governance',
      dueDateIso: addDaysIso(joinIso, 30),
    });
  }

  tasks.push(
    {
      taskCodeSuffix: 'PROBATION-6M',
      title: `${offer.probationMonths}-Month Probation Check-In Review — ${candidateLabel}`,
      category: 'PERFORMANCE',
      priority: 'HIGH',
      action: `Conduct ${offer.probationMonths}-month probation check-in with hiring supervisor (${offer.hiringDepartmentCode}/${offer.hiringDivisionCode}). Criteria: ${criteriaSummary}.`,
      departmentCode: OFFER_DIVISION_ROUTING.MERIT_KPI.departmentCode,
      divisionCode: OFFER_DIVISION_ROUTING.MERIT_KPI.divisionCode,
      supervisorCode: OFFER_DIVISION_ROUTING.MERIT_KPI.supervisorCode,
      supervisorChain: OFFER_DIVISION_ROUTING.MERIT_KPI.supervisorChain,
      statutoryAuthority: 'UAE Labour Law',
      dueDateIso: addMonthsIso(joinIso, offer.probationMonths),
    },
    {
      taskCodeSuffix: 'SPONSORSHIP-12M',
      title: `${offer.sponsorshipReviewMonths}-Month Sponsorship Review (Visa & Medical Insurance) — ${candidateLabel}`,
      category: 'PERFORMANCE',
      priority: 'CRITICAL',
      action: `Evaluate ${candidateLabel} for post-review rewards (${offer.postProbationRewards.join(', ')}) at month ${offer.sponsorshipReviewMonths}. Criteria: ${criteriaSummary}.`,
      departmentCode: OFFER_DIVISION_ROUTING.MERIT_KPI.departmentCode,
      divisionCode: OFFER_DIVISION_ROUTING.MERIT_KPI.divisionCode,
      supervisorCode: OFFER_DIVISION_ROUTING.MERIT_KPI.supervisorCode,
      supervisorChain: OFFER_DIVISION_ROUTING.MERIT_KPI.supervisorChain,
      statutoryAuthority: 'HR / MD Governance',
      dueDateIso: addMonthsIso(joinIso, offer.sponsorshipReviewMonths),
    }
  );

  return tasks;
}
