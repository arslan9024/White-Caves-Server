/**
 * Lead Fleet Reconciliation & Sheet Sync Admin Routes
 * AEGIS V6.0: AEG-042 (<350 lines), RBAC protected
 */

import { Router, type Request, type Response } from 'express';
import { requireRole } from '../middleware/auth.js';
import {
  buildLiveFleetSessions,
  fleetLeadReconcilerService,
} from '../services/whatsapp/fleetLeadReconciler.service.js';
import { sheetIceColdSyncService, type SheetLeadRow } from '../services/leads/sheetIceColdSync.service.js';

export const leadSyncRouter = Router();

/**
 * POST /api/leads/reconcile-fleet?dryRun=true|false
 * Triggers sequential WhatsApp fleet reconciliation and optional sheet sync.
 */
leadSyncRouter.post(
  '/reconcile-fleet',
  requireRole('ADMIN', 'MANAGING_DIRECTOR'),
  async (req: Request, res: Response) => {
    try {
      const dryRun = req.query.dryRun !== 'false';
      const sheetRows = Array.isArray(req.body?.sheetRows)
        ? (req.body.sheetRows as SheetLeadRow[])
        : [];

      const sheetSummary =
        sheetRows.length > 0
          ? await sheetIceColdSyncService.syncRows(sheetRows, { dryRun })
          : await sheetIceColdSyncService.syncFromGoogleSheet({ dryRun });

      const sessions = buildLiveFleetSessions();
      const fleetSummary = await fleetLeadReconcilerService.reconcileFleet(sessions, { dryRun });

      res.json({
        success: true,
        dryRun,
        sheetSummary,
        fleetSummary,
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Fleet reconciliation failed',
      });
    }
  },
);
