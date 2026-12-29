/**
 * jobOffer.service.ts — OOP Job Offer Lifecycle Service (AEG-042 / AEG-046)
 */

import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import {
  DEFAULT_COMMISSION_SLABS,
  validateCommissionSlabs,
  type CommissionCalculationMode,
  type CommissionSlabTier,
} from '../../../shared/contracts/commissionSlab.fp.js';
import { COMPANY_CONFIG } from '../../../shared/contracts/company.config.js';
import { maskEmailContact, maskPhoneContact } from '../../middleware/privacySanitizer.fp.js';
import logger from '../../utils/logger.js';
import {
  DEFAULT_ANNUAL_LEAVE_RULE,
  DEFAULT_HIRING_DEPARTMENT_CODE,
  DEFAULT_HIRING_DIVISION_CODE,
  DEFAULT_POST_PROBATION_REWARDS,
  DEFAULT_PROBATION_MONTHS,
  DEFAULT_RECRUITING_DIVISION_CODE,
  DEFAULT_REVIEW_CRITERIA,
  DEFAULT_SPONSORSHIP_REVIEW_MONTHS,
  DEFAULT_WORK_LOCATION,
  DEFAULT_WORK_SUPPORT,
  DEFAULT_WORKING_SCHEDULE,
} from './jobOffer.constants.js';
import type {
  JobOfferPayload,
  JobOfferStatus,
  OfferTransitionAction,
  RemunerationModel,
} from './jobOffer.types.js';
import { mapJobOfferRowToPayload, type PrismaJobOfferRow } from './jobOfferMapper.fp.js';
import {
  evaluateVisaEligibility,
  requiresManagementApproval,
  resolveTransitionTarget,
} from './offerLifecycle.fp.js';
import { stripForbiddenBrands } from './offerLetterTemplate.fp.js';
import { computeTokenExpiry, generateAcceptanceToken } from './offerToken.fp.js';
import { OnboardingTaskService } from './onboardingTask.service.js';

export class JobOfferService {
  private readonly prisma: PrismaClient;
  private readonly taskService: OnboardingTaskService;

  constructor(prismaClient: PrismaClient) {
    this.prisma = prismaClient;
    this.taskService = new OnboardingTaskService(prismaClient);
  }

  public async listOffers(filters?: { status?: string; hiringDepartmentCode?: string }) {
    const where: Record<string, unknown> = {};
    if (filters?.status) where.status = filters.status;
    if (filters?.hiringDepartmentCode) where.hiringDepartmentCode = filters.hiringDepartmentCode;

    return this.prisma.jobOffer.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
  }

  public async getOfferById(id: string) {
    return this.prisma.jobOffer.findUnique({ where: { id } });
  }

  public async createDraft(
    input: Partial<JobOfferPayload> & {
      applicantFullName: string;
      applicantEmail: string;
      applicantPhone: string;
      positionTitle: string;
      jobRole: string;
      proposedJoiningDate: string;
    },
    actorUserId?: string
  ) {
    const slabs: readonly CommissionSlabTier[] =
      input.commissionSlabs && input.commissionSlabs.length > 0
        ? input.commissionSlabs
        : DEFAULT_COMMISSION_SLABS;

    const validation = validateCommissionSlabs(slabs);
    if (!validation.valid) {
      throw new Error(`Invalid commission slabs: ${validation.errors.join(' ')}`);
    }

    const offerCode = `WC-OFF-${new Date().getUTCFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const created = await this.prisma.jobOffer.create({
      data: {
        offerCode,
        candidateId: input.candidateId ?? null,
        applicationId: input.applicationId ?? null,
        applicantFullName: stripForbiddenBrands(input.applicantFullName),
        applicantEmail: input.applicantEmail.trim().toLowerCase(),
        applicantPhone: input.applicantPhone.trim(),
        applicantVisaType: input.applicantVisaType ?? null,
        applicantVisaExpiry: input.applicantVisaExpiry ? new Date(input.applicantVisaExpiry) : null,
        companyName: stripForbiddenBrands(input.companyName || COMPANY_CONFIG.NAME),
        officeLocation: stripForbiddenBrands(input.officeLocation || COMPANY_CONFIG.OFFICE_ADDRESS),
        positionTitle: stripForbiddenBrands(input.positionTitle),
        jobRole: stripForbiddenBrands(input.jobRole),
        hiringDepartmentCode: input.hiringDepartmentCode || DEFAULT_HIRING_DEPARTMENT_CODE,
        hiringDivisionCode: input.hiringDivisionCode || DEFAULT_HIRING_DIVISION_CODE,
        recruitingDivisionCode: input.recruitingDivisionCode || DEFAULT_RECRUITING_DIVISION_CODE,
        workLocation: input.workLocation || DEFAULT_WORK_LOCATION,
        remunerationModel: (input.remunerationModel || 'COMMISSION_ONLY') as RemunerationModel,
        basicSalaryAed: input.basicSalaryAed ?? null,
        commissionMode: (input.commissionMode || 'PROGRESSIVE') as CommissionCalculationMode,
        commissionSlabs: slabs as unknown as object,
        workSupport: (input.workSupport || DEFAULT_WORK_SUPPORT) as unknown as object,
        probationMonths: input.probationMonths ?? DEFAULT_PROBATION_MONTHS,
        candidateTrack: input.candidateTrack ?? 'FRESHER',
        requiredDealsInProbation: input.requiredDealsInProbation ?? 1,
        sponsorshipReviewMonths:
          input.sponsorshipReviewMonths ?? DEFAULT_SPONSORSHIP_REVIEW_MONTHS,
        annualLeaveRule: (input.annualLeaveRule || DEFAULT_ANNUAL_LEAVE_RULE) as unknown as object,
        proposedJoiningDate: new Date(input.proposedJoiningDate),
        workingSchedule: (input.workingSchedule || DEFAULT_WORKING_SCHEDULE) as unknown as object,
        postProbationRewards: [...(input.postProbationRewards || DEFAULT_POST_PROBATION_REWARDS)],
        reviewCriteria: [...(input.reviewCriteria || DEFAULT_REVIEW_CRITERIA)],
        status: 'DRAFT',
        customNotes: input.customNotes ? stripForbiddenBrands(input.customNotes) : null,
        generatedTaskCodes: [],
        createdByUserId: actorUserId ?? null,
      },
    });

    logger.info('[JobOfferService] Created draft offer', {
      offerCode: created.offerCode,
      applicantEmail: maskEmailContact(created.applicantEmail),
      applicantPhone: maskPhoneContact(created.applicantPhone),
      hiringDepartmentCode: created.hiringDepartmentCode,
      actorUserId: actorUserId ?? 'system',
    });

    return created;
  }

  public async updateDraft(id: string, patch: Partial<JobOfferPayload>) {
    const existing = await this.prisma.jobOffer.findUnique({ where: { id } });
    if (!existing) throw new Error('Job offer not found');
    if (existing.status !== 'DRAFT' && existing.status !== 'PENDING_APPROVAL') {
      throw new Error(`Cannot edit job offer in status ${existing.status}.`);
    }

    if (patch.commissionSlabs) {
      const validation = validateCommissionSlabs(patch.commissionSlabs);
      if (!validation.valid) {
        throw new Error(`Invalid commission slabs: ${validation.errors.join(' ')}`);
      }
    }

    return this.prisma.jobOffer.update({
      where: { id },
      data: {
        ...(patch.applicantFullName !== undefined && {
          applicantFullName: stripForbiddenBrands(patch.applicantFullName),
        }),
        ...(patch.applicantEmail !== undefined && {
          applicantEmail: patch.applicantEmail.trim().toLowerCase(),
        }),
        ...(patch.applicantPhone !== undefined && { applicantPhone: patch.applicantPhone.trim() }),
        ...(patch.applicantVisaType !== undefined && { applicantVisaType: patch.applicantVisaType }),
        ...(patch.applicantVisaExpiry !== undefined && {
          applicantVisaExpiry: patch.applicantVisaExpiry
            ? new Date(patch.applicantVisaExpiry)
            : null,
        }),
        ...(patch.positionTitle !== undefined && {
          positionTitle: stripForbiddenBrands(patch.positionTitle),
        }),
        ...(patch.jobRole !== undefined && { jobRole: stripForbiddenBrands(patch.jobRole) }),
        ...(patch.hiringDepartmentCode !== undefined && {
          hiringDepartmentCode: patch.hiringDepartmentCode,
        }),
        ...(patch.hiringDivisionCode !== undefined && {
          hiringDivisionCode: patch.hiringDivisionCode,
        }),
        ...(patch.remunerationModel !== undefined && {
          remunerationModel: patch.remunerationModel,
        }),
        ...(patch.basicSalaryAed !== undefined && { basicSalaryAed: patch.basicSalaryAed }),
        ...(patch.commissionMode !== undefined && { commissionMode: patch.commissionMode }),
        ...(patch.commissionSlabs !== undefined && {
          commissionSlabs: patch.commissionSlabs as unknown as object,
        }),
        ...(patch.workSupport !== undefined && {
          workSupport: patch.workSupport as unknown as object,
        }),
        ...(patch.probationMonths !== undefined && { probationMonths: patch.probationMonths }),
        ...(patch.candidateTrack !== undefined && { candidateTrack: patch.candidateTrack }),
        ...(patch.requiredDealsInProbation !== undefined && {
          requiredDealsInProbation: patch.requiredDealsInProbation,
        }),
        ...(patch.sponsorshipReviewMonths !== undefined && {
          sponsorshipReviewMonths: patch.sponsorshipReviewMonths,
        }),
        ...(patch.annualLeaveRule !== undefined && {
          annualLeaveRule: patch.annualLeaveRule as unknown as object,
        }),
        ...(patch.proposedJoiningDate !== undefined && {
          proposedJoiningDate: new Date(patch.proposedJoiningDate),
        }),
        ...(patch.workingSchedule !== undefined && {
          workingSchedule: patch.workingSchedule as unknown as object,
        }),
        ...(patch.postProbationRewards !== undefined && {
          postProbationRewards: [...patch.postProbationRewards],
        }),
        ...(patch.reviewCriteria !== undefined && { reviewCriteria: [...patch.reviewCriteria] }),
        ...(patch.customNotes !== undefined && {
          customNotes: patch.customNotes ? stripForbiddenBrands(patch.customNotes) : null,
        }),
      },
    });
  }

  public async transitionOffer(
    id: string,
    action: OfferTransitionAction,
    actorUserId?: string
  ) {
    const existing = await this.prisma.jobOffer.findUnique({ where: { id } });
    if (!existing) throw new Error('Job offer not found');

    const check = resolveTransitionTarget(existing.status as JobOfferStatus, action);
    if (!check.allowed) {
      throw new Error(check.reason || 'Invalid transition');
    }

    const payload = this.toPayload(existing);
    const approvalCheck = requiresManagementApproval({
      commissionSlabs: payload.commissionSlabs,
      remunerationModel: payload.remunerationModel,
      positionTitle: payload.positionTitle,
      proposedJoiningDate: payload.proposedJoiningDate,
      applicantVisaExpiry: payload.applicantVisaExpiry,
    });

    if (action === 'SEND' && existing.status === 'DRAFT' && approvalCheck.required) {
      throw new Error(
        `Offer requires Executive/MD approval before sending: ${approvalCheck.reasons.join(' ')}`
      );
    }

    const now = new Date();
    let generatedTaskCodes = existing.generatedTaskCodes;

    if (check.targetStatus === 'ACCEPTED') {
      generatedTaskCodes = await this.taskService.createTasksForAcceptedOffer(
        existing.offerCode,
        { ...payload, status: 'ACCEPTED' }
      );
    }

    const updated = await this.prisma.jobOffer.update({
      where: { id },
      data: {
        status: check.targetStatus,
        ...(check.targetStatus === 'APPROVED' && {
          approvedByUserId: actorUserId ?? null,
          approvedAt: now,
        }),
        ...(check.targetStatus === 'SENT' && {
          sentAt: now,
          acceptanceToken: existing.acceptanceToken ?? generateAcceptanceToken(),
          acceptanceTokenExpiresAt: computeTokenExpiry(now),
        }),
        ...(['ACCEPTED', 'DECLINED'].includes(check.targetStatus) && { respondedAt: now }),
        generatedTaskCodes,
      },
    });

    logger.info('[JobOfferService] Transitioned offer', {
      offerCode: updated.offerCode,
      from: existing.status,
      to: updated.status,
      applicantEmail: maskEmailContact(updated.applicantEmail),
      generatedTasks: generatedTaskCodes.length,
      actorUserId: actorUserId ?? 'system',
    });

    return {
      offer: updated,
      visaEligibility: evaluateVisaEligibility(
        payload.proposedJoiningDate,
        payload.applicantVisaExpiry
      ),
      approvalCheck,
    };
  }

  public toPayload(record: PrismaJobOfferRow): JobOfferPayload {
    return mapJobOfferRowToPayload(record);
  }
}
