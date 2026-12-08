import { Router, type Request, type Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import { RupOrchestratorService } from '../services/orchestrator/rupOrchestrator.service.js';
import { getHrJobDescriptionsByAmgr } from '../services/orchestrator/hrJobDescription.service.js';

export function createTmsRupRouter(prisma: PrismaClient): Router {
  const router = Router();
  const orchestrator = new RupOrchestratorService(prisma);

  router.post('/clawback-sweep', async (_req: Request, res: Response) => {
    try {
      const result = await orchestrator.runLeadClawbackSweep();
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error).message });
    }
  });

  router.post('/tasks/:taskId/verify', async (req: Request, res: Response) => {
    try {
      const taskId = String(req.params.taskId);
      const { status, proofPayload, failureReason } = req.body as {
        status?: 'VERIFIED' | 'FAILED';
        proofPayload?: Record<string, unknown>;
        failureReason?: string;
      };

      if (status !== 'VERIFIED' && status !== 'FAILED') {
        res.status(400).json({ ok: false, error: 'status must be VERIFIED or FAILED' });
        return;
      }

      const result = await orchestrator.updateTaskStatus(taskId, status, proofPayload, failureReason);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error).message });
    }
  });

  router.post('/deals/:dealId/unlock-closed-paid', async (req: Request, res: Response) => {
    try {
      const result = await orchestrator.unlockDealClosedPaid(String(req.params.dealId));
      res.json({ ok: true, dealLifecycle: result });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error).message });
    }
  });

  router.get('/hr/job-descriptions/:amgrCode', async (req: Request, res: Response) => {
    try {
      const result = await getHrJobDescriptionsByAmgr(prisma, String(req.params.amgrCode));
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error).message });
    }
  });

  return router;
}
