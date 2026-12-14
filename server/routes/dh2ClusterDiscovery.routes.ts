// server/routes/dh2ClusterDiscovery.routes.ts (< 120 lines | AEG-042 & AEG-051)
import { Router, type Request, type Response } from 'express';
import { dh2ClusterDiscoveryService } from '../services/leads/dh2ClusterDiscovery.service';

const router = Router();

router.post('/discovery/sync-graph', (req: Request, res: Response) => {
  const {
    sheetRows = [],
    contactRows = [],
    dryRun = false,
  } = req.body as {
    sheetRows?: Record<string, string>[];
    contactRows?: Record<string, string>[];
    dryRun?: boolean;
  };
  const plan = dh2ClusterDiscoveryService.syncGraph(sheetRows, contactRows, Boolean(dryRun));
  res.json({ ok: true, data: plan });
});

router.post('/discovery/verify-whatsapp', (req: Request, res: Response) => {
  const { batchSize = 25 } = req.body as { batchSize?: number };
  const result = dh2ClusterDiscoveryService.verifyWhatsAppRegistrationBatch(Number(batchSize));
  res.json({ ok: true, data: result });
});

router.get('/discovery/cluster-matrix', (_req: Request, res: Response) => {
  const matrix = dh2ClusterDiscoveryService.getClusterMatrix();
  res.json({ ok: true, data: matrix });
});

export default router;
