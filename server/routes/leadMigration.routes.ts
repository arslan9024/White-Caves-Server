/**
 * leadMigration.routes.ts — Admin API trigger for idempotent historical lead migration.
 * AEG-042 (<350 lines) | AEG-051 (Classification Guard)
 */
import { Router, type Request, type Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { requirePermission } from '../middleware/rbac.js';
import { requireClassification } from '../middleware/classificationGuard.js';
import { leadMigrationService } from '../services/leads/leadMigration.service.js';
import type { RawHistoricalLead } from '../services/leads/leadMigration.fp.js';

const router = Router();

router.post(
  '/run',
  requireClassification('INTERNAL'),
  requirePermission('leads:write'),
  asyncHandler(async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { dryRun?: boolean; leads?: RawHistoricalLead[] };
    const dryRun = Boolean(body.dryRun);
    const leads = Array.isArray(body.leads) ? body.leads : [];

    const summary = await leadMigrationService.ingestBatch(leads, { dryRun });

    res.status(200).json({
      status: 'OK',
      dryRun: summary.dryRun,
      processed: summary.processed,
      inserted: summary.inserted,
      updated: summary.updated,
      skippedDuplicates: summary.skippedDuplicates,
    });
  }),
);

export default router;
