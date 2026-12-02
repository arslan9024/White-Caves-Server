import { Router, type Request, type Response } from 'express';
import { nidOrchestrator } from '../services/nid/nidOrchestrator.service.js';

const router = Router();

/**
 * GET /api/nid/telemetry
 * Returns AEG-043-P masked Natural Intelligent Design bio-telemetry
 */
router.get('/telemetry', (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: nidOrchestrator.getTelemetry(),
  });
});

export default router;
