/**
 * @file server/routes/offPlanSalesDeals.routes.ts
 * @description Express router for /api/off-plan-sales/deals/* (Claire Sinclair · SUP-OP-06 · Floor 6).
 * @compliance AEG-042 (< 350 lines, zero hardcoded values), AEG-047, AEG-051
 */

import { type Request, type Response, Router } from 'express';
import type { OffPlanSaleDealDto, OffPlanSaleStage } from '../../shared/contracts/offPlanSales.types';
import { evaluateOffPlanTransition } from '../../shared/domain/offPlanSalesGate.fp';
import { authenticateToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/rbac.js';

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

const OFF_PLAN_DEALS_STORE = new Map<string, OffPlanSaleDealDto>();

export function createOffPlanSalesDealsRouter(): Router {
  const router = Router();

  router.use(authenticateToken);

  router.get('/', requireRole(...READ_ROLES), (_req: Request, res: Response) => {
    res.setHeader('X-Data-Classification', 'INTERNAL');
    res.json({ ok: true, deals: Array.from(OFF_PLAN_DEALS_STORE.values()) });
  });

  router.post('/', requireRole(...WRITE_ROLES), (req: Request, res: Response) => {
    res.setHeader('X-Data-Classification', 'INTERNAL');
    const body = req.body as Partial<OffPlanSaleDealDto>;
    if (!body.developerName || !body.projectName || !body.unitNumber || !body.agreedPriceAed) {
      res.status(400).json({ ok: false, error: 'developerName, projectName, unitNumber, and agreedPriceAed are required.' });
      return;
    }
    const id = `op-${Date.now()}`;
    const deal: OffPlanSaleDealDto = {
      id,
      dealNumber: `OP-${String(OFF_PLAN_DEALS_STORE.size + 1).padStart(4, '0')}`,
      businessActivity: 'OFF_PLAN_PRIMARY',
      supervisorActorCode: 'SUP-OP-06',
      stage: 'LEAD_QUALIFIED',
      developerName: body.developerName,
      projectName: body.projectName,
      unitNumber: body.unitNumber,
      agreedPriceAed: Number(body.agreedPriceAed),
      oqood4PctPaid: Boolean(body.oqood4PctPaid),
      spaSigned: Boolean(body.spaSigned),
      escrowMilestonesCompleted: Number(body.escrowMilestonesCompleted ?? 0),
      escrowMilestonesTotal: Number(body.escrowMilestonesTotal ?? 4),
    };
    OFF_PLAN_DEALS_STORE.set(id, deal);
    res.status(201).json({ ok: true, deal });
  });

  router.post('/:id/transition', requireRole(...WRITE_ROLES), (req: Request, res: Response) => {
    res.setHeader('X-Data-Classification', 'INTERNAL');
    const dealId = String(req.params.id);
    const deal = OFF_PLAN_DEALS_STORE.get(dealId);
    if (!deal) {
      res.status(404).json({ ok: false, error: `Off-plan deal ${dealId} not found.` });
      return;
    }
    const targetStage = (req.body as { targetStage?: OffPlanSaleStage }).targetStage;
    if (!targetStage) {
      res.status(400).json({ ok: false, error: 'targetStage is required.' });
      return;
    }
    const evaluation = evaluateOffPlanTransition(deal, targetStage);
    if (!evaluation.ok || !evaluation.nextStage) {
      res.status(422).json({ ok: false, error: evaluation.error ?? 'Transition blocked.' });
      return;
    }
    const updated: OffPlanSaleDealDto = { ...deal, stage: evaluation.nextStage };
    OFF_PLAN_DEALS_STORE.set(deal.id, updated);
    res.json({ ok: true, deal: updated });
  });

  return router;
}

export default createOffPlanSalesDealsRouter();
