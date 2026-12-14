// server/routes/hotDealIntake.routes.ts (< 120 lines | AEG-042 & AEG-051)
import { Router, type Request, type Response } from 'express';
import { hotDealIntakeService } from '../services/whatsapp/hotDealIntake.service';
import type { DealPartyRole } from '../services/whatsapp/hotDealIntake.fp';

const router = Router();

router.get('/api/whatsapp/hot-deals/:threadId/intake', (req: Request, res: Response) => {
  res.setHeader('X-Data-Classification', 'INTERNAL');
  const threadId = String(req.params.threadId ?? '');
  const state = hotDealIntakeService.getIntakeState(threadId);
  res.json({ ok: true, intake: state });
});

router.post('/api/whatsapp/hot-deals/:threadId/request-docs', (req: Request, res: Response) => {
  res.setHeader('X-Data-Classification', 'INTERNAL');
  const threadId = String(req.params.threadId ?? '');
  const body = (req.body ?? {}) as { role?: DealPartyRole; clusterName?: string };
  const role: DealPartyRole = body.role ?? 'LANDLORD';
  const clusterName = typeof body.clusterName === 'string' ? body.clusterName : 'DAMAC Hills 2';

  const result = hotDealIntakeService.requestRequiredDocuments(threadId, role, clusterName);
  res.json({ ok: true, ...result });
});

router.post('/api/whatsapp/hot-deals/:threadId/generate-dld-draft', (req: Request, res: Response) => {
  res.setHeader('X-Data-Classification', 'INTERNAL');
  const threadId = String(req.params.threadId ?? '');
  const intake = hotDealIntakeService.prepareDldDraftFromHotThread(threadId);
  res.json({ ok: true, intake });
});

export default router;
