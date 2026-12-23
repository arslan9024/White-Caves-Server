/**
 * leadDedupeReview.routes.ts — Masked admin endpoints for Lead Deduplication
 * & Quarantine Merge Workflow.
 * AEG-042 (< 350 lines) | AEG-051 (CONFIDENTIAL fail-closed DTO) | AEG-043-P
 */

import { Router, type Request, type Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { requireRole } from '../middleware/rbac.js';
import { leadDedupeReviewService } from '../services/leads/leadDedupeReview.service.js';
import { DATA_CLASSIFICATION_HEADER } from '../../src/middleware/dataClassification.js';

const router = Router();
const OBJECT_ID_RE = /^[a-fA-F0-9]{24}$/;

function setConfidentialHeader(res: Response): void {
  res.setHeader(DATA_CLASSIFICATION_HEADER, 'CONFIDENTIAL');
}

function getActorId(req: Request): string {
  const user = (req as unknown as { user?: { id?: string; userId?: string } }).user;
  return String(user?.id ?? user?.userId ?? 'system-admin');
}

/**
 * GET /api/leads/dedupe-queue
 * Returns masked duplicate phone collision clusters and classified quarantine leads.
 */
router.get(
  '/dedupe-queue',
  requireRole('owner', 'admin', 'manager'),
  asyncHandler(async (req: Request, res: Response) => {
    setConfidentialHeader(res);
    const limit = Number(req.query.limit ?? 50);
    const offset = Number(req.query.offset ?? 0);
    if (!Number.isFinite(limit) || limit < 1 || limit > 200 || !Number.isFinite(offset) || offset < 0) {
      res.status(400).json({
        success: false,
        error: 'Invalid pagination parameters (limit: 1..200, offset >= 0)',
        code: 'INVALID_QUERY_PARAMS',
      });
      return;
    }

    const data = await leadDedupeReviewService.getDedupeQueue({ limit, offset });
    res.status(200).json({ success: true, data });
  }),
);

/**
 * POST /api/leads/dedupe-queue/merge
 * Merges duplicate lead records into the canonical survivor, preserving deal history & roles.
 */
router.post(
  '/dedupe-queue/merge',
  requireRole('owner', 'admin', 'manager'),
  asyncHandler(async (req: Request, res: Response) => {
    setConfidentialHeader(res);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const survivorId = typeof body.survivorId === 'string' ? body.survivorId.trim() : '';
    const duplicateIds = Array.isArray(body.duplicateIds)
      ? body.duplicateIds.filter((id): id is string => typeof id === 'string' && OBJECT_ID_RE.test(id.trim()))
      : [];

    if (!OBJECT_ID_RE.test(survivorId) || duplicateIds.length === 0) {
      res.status(400).json({
        success: false,
        error: 'Valid 24-hex survivorId and non-empty duplicateIds array are required',
        code: 'INVALID_MERGE_PAYLOAD',
      });
      return;
    }

    const result = await leadDedupeReviewService.mergeDuplicateCluster({
      survivorId,
      duplicateIds,
      actorId: getActorId(req),
    });
    res.status(200).json({ success: true, data: result });
  }),
);

/**
 * POST /api/leads/quarantine/resolve
 * Recovers or archives a `phone_quarantined` lead record with fail-closed validation.
 */
router.post(
  '/quarantine/resolve',
  requireRole('owner', 'admin', 'manager'),
  asyncHandler(async (req: Request, res: Response) => {
    setConfidentialHeader(res);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const leadId = typeof body.leadId === 'string' ? body.leadId.trim() : '';
    const action = body.action === 'RECOVER' || body.action === 'ARCHIVE' ? body.action : null;
    const overridePhone = typeof body.overridePhone === 'string' ? body.overridePhone.trim() : undefined;

    if (!OBJECT_ID_RE.test(leadId) || !action) {
      res.status(400).json({
        success: false,
        error: 'Valid 24-hex leadId and action (RECOVER | ARCHIVE) are required',
        code: 'INVALID_QUARANTINE_PAYLOAD',
      });
      return;
    }

    const result = await leadDedupeReviewService.resolveQuarantinedLead({
      leadId,
      action,
      overridePhone,
      actorId: getActorId(req),
    });
    res.status(200).json({ success: true, data: result });
  }),
);

export default router;
