/**
 * jobOffer.controller.ts — Express Controller for Floor 3 HR Job Offers (AEG-042 / AEG-046)
 */

import type { Request, Response } from 'express';
import {
  DEFAULT_COMMISSION_SLABS,
  simulateCommissionSlab,
  validateCommissionSlabs,
  type CommissionCalculationMode,
  type CommissionSlabTier,
} from '../../../shared/contracts/commissionSlab.fp.js';
import { COMPANY_CONFIG } from '../../../shared/contracts/company.config.js';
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
} from '../../services/hr/jobOffer.constants.js';
import type { JobOfferPayload, OfferTransitionAction } from '../../services/hr/jobOffer.types.js';
import { JobOfferService } from '../../services/hr/jobOffer.service.js';
import {
  renderOfferLetterHtml,
  renderOfferLetterText,
} from '../../services/hr/offerLetterTemplate.fp.js';
import { OfferPdfService } from '../../services/hr/offerPdf.service.js';

type AuthedRequest = Request & { user?: { id?: string; role?: string } };

export class JobOfferController {
  private readonly offerService: JobOfferService;
  private readonly pdfService: OfferPdfService;

  constructor(offerService: JobOfferService, pdfService = new OfferPdfService()) {
    this.offerService = offerService;
    this.pdfService = pdfService;
  }

  public list = async (req: Request, res: Response): Promise<void> => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const hiringDepartmentCode =
        typeof req.query.hiringDepartmentCode === 'string'
          ? req.query.hiringDepartmentCode
          : undefined;
      const offers = await this.offerService.listOffers({ status, hiringDepartmentCode });
      res.status(200).json({ success: true, data: offers });
    } catch (err) {
      res.status(500).json({
        success: false,
        error: err instanceof Error ? err.message : 'Failed to list job offers',
      });
    }
  };

  public getById = async (req: Request, res: Response): Promise<void> => {
    try {
      const offer = await this.offerService.getOfferById(String(req.params.id));
      if (!offer) {
        res.status(404).json({ success: false, error: 'Job offer not found' });
        return;
      }
      res.status(200).json({ success: true, data: offer });
    } catch (err) {
      res.status(500).json({
        success: false,
        error: err instanceof Error ? err.message : 'Failed to load job offer',
      });
    }
  };

  public create = async (req: AuthedRequest, res: Response): Promise<void> => {
    try {
      const body = req.body ?? {};
      const required = [
        'applicantFullName',
        'applicantEmail',
        'applicantPhone',
        'positionTitle',
        'jobRole',
        'proposedJoiningDate',
      ];
      const missing = required.filter((field) => !body[field]);
      if (missing.length > 0) {
        res.status(400).json({
          success: false,
          error: `Missing required fields: ${missing.join(', ')}`,
        });
        return;
      }
      const created = await this.offerService.createDraft(body, req.user?.id);
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      res.status(400).json({
        success: false,
        error: err instanceof Error ? err.message : 'Failed to create job offer',
      });
    }
  };

  public update = async (req: Request, res: Response): Promise<void> => {
    try {
      const updated = await this.offerService.updateDraft(String(req.params.id), req.body ?? {});
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update job offer';
      res.status(msg.includes('not found') ? 404 : 400).json({ success: false, error: msg });
    }
  };

  public transition = async (req: AuthedRequest, res: Response): Promise<void> => {
    try {
      const action = req.body?.action as OfferTransitionAction | undefined;
      if (!action) {
        res.status(400).json({ success: false, error: 'action is required' });
        return;
      }
      const result = await this.offerService.transitionOffer(String(req.params.id), action, req.user?.id);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to transition job offer';
      res.status(msg.includes('not found') ? 404 : 409).json({ success: false, error: msg });
    }
  };

  public downloadPdf = async (req: Request, res: Response): Promise<void> => {
    try {
      const record = await this.offerService.getOfferById(String(req.params.id));
      if (!record) {
        res.status(404).json({ success: false, error: 'Job offer not found' });
        return;
      }
      const payload = this.offerService.toPayload(record);
      const pdfBuffer = await this.pdfService.generateOfferPdf(payload);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${record.offerCode}-offer-letter.pdf"`
      );
      res.status(200).send(pdfBuffer);
    } catch (err) {
      res.status(500).json({
        success: false,
        error: err instanceof Error ? err.message : 'Failed to generate offer PDF',
      });
    }
  };

  public simulateCommission = (req: Request, res: Response): void => {
    const grossGciAed = Number(req.body?.grossGciAed ?? 0);
    const mode = (req.body?.mode || 'PROGRESSIVE') as CommissionCalculationMode;
    const slabs = (
      Array.isArray(req.body?.commissionSlabs) && req.body.commissionSlabs.length > 0
        ? req.body.commissionSlabs
        : DEFAULT_COMMISSION_SLABS
    ) as CommissionSlabTier[];

    const validation = validateCommissionSlabs(slabs);
    if (!validation.valid) {
      res.status(400).json({ success: false, errors: validation.errors });
      return;
    }

    const simulation = simulateCommissionSlab(grossGciAed, slabs, mode);
    res.status(200).json({ success: true, data: simulation });
  };

  public renderPreview = (req: Request, res: Response): void => {
    const b = req.body ?? {};
    const payload: JobOfferPayload = {
      offerCode: b.offerCode || 'PREVIEW',
      applicantFullName: b.applicantFullName || 'Applicant Name',
      applicantEmail: b.applicantEmail || 'applicant@example.com',
      applicantPhone: b.applicantPhone || '+971500000000',
      companyName: b.companyName || COMPANY_CONFIG.NAME,
      officeLocation: b.officeLocation || COMPANY_CONFIG.OFFICE_ADDRESS,
      positionTitle: b.positionTitle || 'Property Consultant',
      jobRole: b.jobRole || 'Sales & Leasing Agent (Secondary/Offplan)',
      hiringDepartmentCode: b.hiringDepartmentCode || DEFAULT_HIRING_DEPARTMENT_CODE,
      hiringDivisionCode: b.hiringDivisionCode || DEFAULT_HIRING_DIVISION_CODE,
      recruitingDivisionCode: b.recruitingDivisionCode || DEFAULT_RECRUITING_DIVISION_CODE,
      workLocation: b.workLocation || DEFAULT_WORK_LOCATION,
      remunerationModel: b.remunerationModel || 'COMMISSION_ONLY',
      basicSalaryAed: b.basicSalaryAed ?? null,
      commissionMode: b.commissionMode || 'PROGRESSIVE',
      commissionSlabs:
        Array.isArray(b.commissionSlabs) && b.commissionSlabs.length > 0
          ? b.commissionSlabs
          : DEFAULT_COMMISSION_SLABS,
      workSupport: b.workSupport || DEFAULT_WORK_SUPPORT,
      probationMonths: Number(b.probationMonths ?? DEFAULT_PROBATION_MONTHS),
      sponsorshipReviewMonths: Number(
        b.sponsorshipReviewMonths ?? DEFAULT_SPONSORSHIP_REVIEW_MONTHS
      ),
      annualLeaveRule: b.annualLeaveRule || DEFAULT_ANNUAL_LEAVE_RULE,
      proposedJoiningDate: b.proposedJoiningDate || new Date().toISOString().slice(0, 10),
      workingSchedule: b.workingSchedule || DEFAULT_WORKING_SCHEDULE,
      postProbationRewards: b.postProbationRewards || DEFAULT_POST_PROBATION_REWARDS,
      reviewCriteria: b.reviewCriteria || DEFAULT_REVIEW_CRITERIA,
      status: b.status || 'DRAFT',
      customNotes: b.customNotes ?? null,
    };

    res.status(200).json({
      success: true,
      data: {
        html: renderOfferLetterHtml(payload),
        text: renderOfferLetterText(payload),
      },
    });
  };
}
