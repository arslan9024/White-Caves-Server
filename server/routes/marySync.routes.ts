import { Router, type Request, type Response } from 'express';
import { marySheetSyncService } from '../services/mary/marySheetSync.service.js';

const router = Router();

router.post('/sync-cluster', async (req: Request, res: Response) => {
  try {
    const { cluster, vacantUnits, municipalityByUnit } = req.body || {};
    if (!cluster || !Array.isArray(vacantUnits)) {
      res.status(400).json({ ok: false, error: 'cluster and vacantUnits[] are required' });
      return;
    }
    const result = await marySheetSyncService.syncClusterStatus({
      cluster: String(cluster),
      vacantUnits: vacantUnits.map(String),
      municipalityByUnit,
    });
    res.json(result);
  } catch (err: unknown) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Sync failed' });
  }
});

export default router;
