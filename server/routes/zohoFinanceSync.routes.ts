// server/routes/zohoFinanceSync.routes.ts (< 120 lines | AEG-042 & AEG-051)
import { Router, type Request, type Response } from 'express';
import { zohoFinanceSyncService } from '../services/finance/zohoFinanceSync.service';

const router = Router();

router.post('/deals/:dealId/zoho-invoice', (req: Request, res: Response) => {
  const dealId = String(req.params.dealId || '');
  const { grossCommissionFils = 0, agentSplitBps = 5000 } = req.body as {
    grossCommissionFils?: number;
    agentSplitBps?: number;
  };
  const result = zohoFinanceSyncService.syncDealInvoiceToZoho(
    dealId,
    Number(grossCommissionFils),
    Number(agentSplitBps),
  );
  res.status(201).json({ ok: true, data: result });
});

router.post('/deals/:dealId/zoho-receipt', (req: Request, res: Response) => {
  const dealId = String(req.params.dealId || '');
  try {
    const result = zohoFinanceSyncService.recordClientReceiptInZoho(dealId, req.body);
    res.status(201).json({ ok: true, data: result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Receipt error' });
  }
});

router.get('/payroll/wps-sif/:monthIso', (req: Request, res: Response) => {
  const monthIso = String(req.params.monthIso || '');
  const batch = zohoFinanceSyncService.generateWpsSifBatch(monthIso);
  res.json({ ok: true, data: batch });
});

router.get('/tax/fta-vat201', (req: Request, res: Response) => {
  const startIso = String(req.query.startIso || '');
  const endIso = String(req.query.endIso || '');
  const summary = zohoFinanceSyncService.exportFtaVat201Report(startIso, endIso);
  res.json({ ok: true, data: summary });
});

export default router;
