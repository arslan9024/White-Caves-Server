// server/routes/maryInventoryApproval.routes.ts (< 120 lines | AEG-042 & AEG-051)
import { Router, type Request, type Response } from 'express';
import { maryInventoryApprovalService } from '../services/deals/maryInventoryApproval.service';
import type { HotLeadSummary } from '../services/deals/maryInventoryApproval.fp';
import type { DealFinancialSnapshot } from '../services/finance/dealCashPayroll.fp';

const router = Router();

router.post('/whatsapp/hot-deals/:threadId/send-to-inventory', (req: Request, res: Response) => {
  const threadId = String(req.params.threadId || '');
  const body = req.body as Omit<HotLeadSummary, 'threadId'>;
  const record = maryInventoryApprovalService.sendHotLeadToMaryQueue({ ...body, threadId });
  res.status(201).json({ ok: true, data: record });
});

router.post('/inventory/:propertyId/portal-approval', (req: Request, res: Response) => {
  const propertyId = String(req.params.propertyId || '');
  const approvedBy = String((req.body as { approvedBy?: string })?.approvedBy || 'Mary');
  const approveForPortal = Boolean((req.body as { approveForPortal?: boolean })?.approveForPortal);
  try {
    const result = maryInventoryApprovalService.approvePropertyForPortal(
      propertyId,
      approvedBy,
      approveForPortal,
    );
    res.json({ ok: result.gate.allowed, data: result.record, gate: result.gate });
  } catch (err) {
    res.status(404).json({ ok: false, error: err instanceof Error ? err.message : 'Not found' });
  }
});

router.post('/deals/:dealId/atomic-close', (req: Request, res: Response) => {
  const dealId = String(req.params.dealId || '');
  const body = req.body as Omit<DealFinancialSnapshot, 'dealId'>;
  const result = maryInventoryApprovalService.atomicCloseDeal({ ...body, dealId });
  if (!result.closed) {
    res.status(409).json({ ok: false, ...result });
    return;
  }
  res.json({ ok: true, ...result });
});

export default router;
