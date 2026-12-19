/**
 * @file server/routes/secondarySalesDeals.routes.ts
 * @description Express router for /api/secondary-sales/deals/* enforcing authenticateToken, RBAC,
 *              multer.memoryStorage() (MAX_UPLOAD_BYTES), and clean 400/401/403/404/409/422 mapping.
 * @compliance AEG-042 (< 350 lines, zero hardcoded values), AEG-047, AEG-051
 */

import { type NextFunction, type Request, type Response, Router } from 'express';
import multer from 'multer';
import { MAX_UPLOAD_BYTES } from '../../shared/contracts/secondarySales.constants';
import { createSecondarySalesDealsController } from '../controllers/secondarySalesDealsController';
import { authenticateToken } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { requireRole } from '../middleware/rbac.js';
import {
  secondarySalesOrchestrator,
  type SecondarySalesOrchestratorService,
} from '../services/sales/secondarySalesOrchestrator.service';

const READ_ROLES = [
  'owner',
  'admin',
  'director',
  'manager',
  'supervisor',
  'secondary-sales-agent',
  'sales_agent',
  'finance',
  'accounts_staff',
  'agent',
] as const;

const WRITE_ROLES = [
  'owner',
  'admin',
  'director',
  'manager',
  'supervisor',
  'secondary-sales-agent',
  'sales_agent',
  'finance',
] as const;

function createMemoryUpload() {
  const storage =
    typeof multer.memoryStorage === 'function' ? multer.memoryStorage() : undefined;
  return multer({
    ...(storage ? { storage } : {}),
    limits: { fileSize: MAX_UPLOAD_BYTES },
  });
}

function routerErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      code: err.code ?? 'AUTH_OR_REQUEST_ERROR',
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

export function createSecondarySalesDealsRouter(
  orchestrator: SecondarySalesOrchestratorService = secondarySalesOrchestrator,
): Router {
  const router = Router();
  const controller = createSecondarySalesDealsController(orchestrator);
  const upload = createMemoryUpload();

  const uploadSingleDoc = upload.single('document');
  const uploadKycFields =
    typeof upload.fields === 'function'
      ? upload.fields([
          { name: 'passport', maxCount: 1 },
          { name: 'emiratesId', maxCount: 1 },
        ])
      : (_req: Request, _res: Response, next: NextFunction) => next();

  router.use(authenticateToken);

  router.get('/', requireRole(...READ_ROLES), controller.listDeals);
  router.post('/', requireRole(...WRITE_ROLES), controller.createDeal);
  router.get('/:dealId', requireRole(...READ_ROLES), controller.getDeal);

  router.patch('/:dealId/checklist', requireRole(...WRITE_ROLES), controller.updateChecklist);
  router.post(
    '/:dealId/checklist/:itemNumber/upload',
    requireRole(...WRITE_ROLES),
    uploadSingleDoc,
    controller.uploadChecklistDoc,
  );
  router.post(
    '/:dealId/kyc-merge',
    requireRole(...WRITE_ROLES),
    uploadKycFields,
    controller.mergeKyc,
  );
  router.post('/:dealId/clear-finance', requireRole(...WRITE_ROLES), controller.clearFinance);
  router.post('/:dealId/schedule-trustee', requireRole(...WRITE_ROLES), controller.scheduleTrustee);
  router.post('/:dealId/transition', requireRole(...WRITE_ROLES), controller.transitionStage);

  router.use(routerErrorHandler);
  return router;
}

export const secondarySalesDealsRouter = createSecondarySalesDealsRouter();
export default secondarySalesDealsRouter;
