/**
 * @file lifecycle.routes.ts
 * @description DEPT-09 Root-to-Leaf Connected Lifecycle API Route (Lyra Vance).
 */

import { Router, type Request, type Response } from 'express';
import authenticate from '../../middleware/auth.js';
import { LifecycleGraphService } from '../../services/lifecycle/lifecycleGraph.service.js';
import { seedWhiteCavesLifecycleTopology } from '../../services/lifecycle/whiteCavesLifecycleTopology.fp.js';
import { WHITE_CAVES_LIFECYCLE_SEED_NODES } from '../../services/lifecycle/whiteCavesLifecycleTopology.constants.js';
import type { LifecycleStage } from '../../services/lifecycle/lifecycle.types.js';

const router = Router();
const lifecycleGraph = new LifecycleGraphService();
seedWhiteCavesLifecycleTopology(lifecycleGraph);

router.get('/', authenticate, (_req: Request, res: Response) => {
  res.json({
    ok: true,
    status: 'TOPOLOGY_READY',
    supervisor: 'lyra-vance',
    nodes: WHITE_CAVES_LIFECYCLE_SEED_NODES.map((n) => lifecycleGraph.getNode(n.id) ?? n),
  });
});

router.get('/:id/rollup', authenticate, (req: Request, res: Response) => {
  const result = lifecycleGraph.getRollup(String(req.params.id));
  res.status(result.ok ? 200 : 404).json(result);
});

router.post('/:id/transition', authenticate, (req: Request, res: Response) => {
  const nextStage = req.body?.stage as LifecycleStage | undefined;
  if (!nextStage) {
    res.status(400).json({ ok: false, status: 'MISSING_STAGE', error: 'stage is required' });
    return;
  }
  const result = lifecycleGraph.transitionNode(String(req.params.id), nextStage);
  res.status(result.ok ? 200 : 400).json(result);
});

export default router;
