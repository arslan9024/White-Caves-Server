/**
 * @file server/controllers/secondarySalesDealsController.ts
 * @description Express handlers for /api/secondary-sales/deals/* emitting X-Data-Classification: INTERNAL
 *              and fail-closed SecondarySaleDealDto projections (AEG-051).
 * @compliance AEG-042 (< 350 lines), AEG-047, AEG-051
 */

import type { NextFunction, Request, Response } from 'express';
import type { SalesBusinessActivity } from '../../shared/contracts/salesActivity.types';
import { FLOOR_6_SUPERVISORS, normalizeSalesBusinessActivity } from '../../shared/contracts/salesActivity.constants';
import type { SecondarySaleStage } from '../../shared/contracts/secondarySales.types';
import { KycPdfMergeError } from '../services/dld/kycPdfMerger.types';
import {
  type ChecklistPatchRequest,
  type ClearFinanceRequest,
  type CreateDealRequest,
  type ScheduleTrusteeRequest,
  SecondarySalesDomainError,
  secondarySalesOrchestrator,
  type SecondarySalesOrchestratorService,
  type UploadedBinaryFile,
} from '../services/sales/secondarySalesOrchestrator.service';

const DATA_CLASSIFICATION_HEADER = 'X-Data-Classification';
const DATA_CLASSIFICATION_INTERNAL = 'INTERNAL';

type MulterFileMap = Record<string, UploadedBinaryFile[] | undefined>;

function setInternalClassification(res: Response): void {
  res.setHeader(DATA_CLASSIFICATION_HEADER, DATA_CLASSIFICATION_INTERNAL);
}

function handleControllerError(err: unknown, res: Response, next: NextFunction): void {
  if (err instanceof SecondarySalesDomainError) {
    res.status(err.statusCode).json({
      success: false,
      code: err.code,
      error: err.message,
      message: err.message,
      blockingErrors: err.blockingErrors,
      ...(err.gateEvaluation ? { gateEvaluation: err.gateEvaluation, gateResult: err.gateEvaluation } : {}),
      ...(err.financeSummary ? { financeSummary: err.financeSummary } : {}),
    });
    return;
  }

  if (err instanceof KycPdfMergeError) {
    res.status(err.statusCode).json({
      success: false,
      code: err.code,
      error: err.message,
      message: err.message,
    });
    return;
  }

  if (err && typeof err === 'object' && 'name' in err && (err as { name: string }).name === 'MulterError') {
    const multerErr = err as { code?: string; message?: string };
    res.status(400).json({
      success: false,
      code: multerErr.code ?? 'UPLOAD_ERROR',
      error: multerErr.message ?? 'Invalid file upload.',
      message: multerErr.message ?? 'Invalid file upload.',
    });
    return;
  }

  next(err);
}

export function createSecondarySalesDealsController(
  orchestrator: SecondarySalesOrchestratorService = secondarySalesOrchestrator,
) {
  return {
    listDeals: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        setInternalClassification(res);
        const rawActivity = typeof req.query.businessActivity === 'string' ? req.query.businessActivity : undefined;
        const businessActivity: SalesBusinessActivity | undefined = rawActivity
          ? normalizeSalesBusinessActivity(rawActivity) ?? undefined
          : undefined;
        const stage = typeof req.query.stage === 'string' ? (req.query.stage as SecondarySaleStage) : undefined;
        const supervisorCode = typeof req.query.supervisorCode === 'string' ? req.query.supervisorCode : undefined;

        const deals = await orchestrator.listDeals({ businessActivity, stage, supervisorCode });
        res.status(200).json({
          success: true,
          classification: DATA_CLASSIFICATION_INTERNAL,
          count: deals.length,
          data: deals,
          supervisorRouting: {
            OFF_PLAN_PRIMARY: FLOOR_6_SUPERVISORS.OFF_PLAN_PRIMARY,
            SECONDARY_RESALE: FLOOR_6_SUPERVISORS.SECONDARY_RESALE,
          },
        });
      } catch (err) {
        handleControllerError(err, res, next);
      }
    },

    createDeal: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        setInternalClassification(res);
        const body = (req.body ?? {}) as Partial<CreateDealRequest>;
        const deal = await orchestrator.createDeal({
          title: String(body.title ?? ''),
          location: String(body.location ?? ''),
          businessActivity: body.businessActivity,
          salePriceAed: Number(body.salePriceAed),
          commissionRatePct: body.commissionRatePct !== undefined ? Number(body.commissionRatePct) : undefined,
          propertyId: body.propertyId ?? null,
          leadId: body.leadId ?? null,
          seller: body.seller ?? null,
          buyer: body.buyer ?? null,
          hasPowerOfAttorney: body.hasPowerOfAttorney,
          requiresValuationReport: body.requiresValuationReport,
        });
        res.status(201).json({ success: true, classification: DATA_CLASSIFICATION_INTERNAL, data: deal });
      } catch (err) {
        handleControllerError(err, res, next);
      }
    },

    getDeal: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        setInternalClassification(res);
        const dealId = String(req.params.dealId ?? '');
        const deal = await orchestrator.getDeal(dealId);
        res.status(200).json({ success: true, classification: DATA_CLASSIFICATION_INTERNAL, data: deal });
      } catch (err) {
        handleControllerError(err, res, next);
      }
    },

    updateChecklist: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        setInternalClassification(res);
        const dealId = String(req.params.dealId ?? '');
        const payload = (req.body ?? {}) as ChecklistPatchRequest;
        const deal = await orchestrator.updateChecklist(dealId, payload);
        res.status(200).json({ success: true, classification: DATA_CLASSIFICATION_INTERNAL, data: deal });
      } catch (err) {
        handleControllerError(err, res, next);
      }
    },

    uploadChecklistDoc: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        setInternalClassification(res);
        const dealId = String(req.params.dealId ?? '');
        const itemNumber = Number.parseInt(String(req.params.itemNumber ?? ''), 10);
        const file = req.file as UploadedBinaryFile | undefined;
        const deal = await orchestrator.uploadChecklistDocument(dealId, itemNumber, file);
        res.status(200).json({ success: true, classification: DATA_CLASSIFICATION_INTERNAL, data: deal });
      } catch (err) {
        handleControllerError(err, res, next);
      }
    },

    mergeKyc: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        setInternalClassification(res);
        const dealId = String(req.params.dealId ?? '');
        const partyRole = String((req.body as { partyRole?: string } | undefined)?.partyRole ?? '');
        const files = (req.files ?? {}) as MulterFileMap;
        const passportFile = files.passport?.[0];
        const emiratesIdFile = files.emiratesId?.[0];
        const result = await orchestrator.mergeKycDocuments(dealId, partyRole, passportFile, emiratesIdFile);
        res.status(200).json({
          success: true,
          classification: DATA_CLASSIFICATION_INTERNAL,
          data: result.deal,
          mergedEvidence: result.mergedEvidence,
        });
      } catch (err) {
        handleControllerError(err, res, next);
      }
    },

    clearFinance: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        setInternalClassification(res);
        const dealId = String(req.params.dealId ?? '');
        const payload = (req.body ?? {}) as ClearFinanceRequest;
        const deal = await orchestrator.clearFinance(dealId, payload);
        res.status(200).json({ success: true, classification: DATA_CLASSIFICATION_INTERNAL, data: deal });
      } catch (err) {
        handleControllerError(err, res, next);
      }
    },

    scheduleTrustee: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        setInternalClassification(res);
        const dealId = String(req.params.dealId ?? '');
        const payload = (req.body ?? {}) as ScheduleTrusteeRequest;
        const result = await orchestrator.scheduleTrustee(dealId, payload);
        res.status(200).json({
          success: true,
          classification: DATA_CLASSIFICATION_INTERNAL,
          data: result.deal,
          bypassed: result.bypassed,
          dispatchPacket: result.dispatchPacket,
          idempotentReplay: result.idempotentReplay,
        });
      } catch (err) {
        handleControllerError(err, res, next);
      }
    },

    transitionStage: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        setInternalClassification(res);
        const dealId = String(req.params.dealId ?? '');
        const targetStage = String((req.body as { targetStage?: string } | undefined)?.targetStage ?? '');
        const deal = await orchestrator.transitionStage(dealId, targetStage);
        res.status(200).json({ success: true, classification: DATA_CLASSIFICATION_INTERNAL, data: deal });
      } catch (err) {
        handleControllerError(err, res, next);
      }
    },
  };
}

export const secondarySalesDealsController = createSecondarySalesDealsController();
