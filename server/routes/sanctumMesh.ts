import { Router, type Request, type Response } from 'express';
import { PrismaClient, type SanctumNodeStatus } from '@prisma/client';
import { sanctumExecutor } from '../services/sanctum/sanctumExecutor.service.js';

const router = Router();
import { prisma } from '../database.js';

/**
 * GET /api/sanctum/tree
 * Paginated/lazy-loaded hierarchy with node counts & status.
 * Query: parentId (optional), tier (optional), page (default 1), limit (default 50)
 */
router.get('/tree', async (req: Request, res: Response) => {
  try {
    const parentId = typeof req.query.parentId === 'string' ? req.query.parentId : undefined;
    const tier = typeof req.query.tier === 'string' ? req.query.tier : undefined;
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 50)));
    const skip = (page - 1) * limit;

    const where = parentId
      ? { parentId }
      : tier
        ? { tier: tier as 'ZOE' | 'DIRECTOR' | 'MANAGER' | 'AMGR' | 'SUPERVISOR' }
        : { tier: 'ZOE' as const };

    const [nodes, total, activeCount, dormantCount] = await Promise.all([
      prisma.sanctumAgentNode.findMany({
        where,
        skip,
        take: limit,
        orderBy: { nodeCode: 'asc' },
        include: { _count: { select: { children: true, tasks: true } } },
      }),
      prisma.sanctumAgentNode.count({ where }),
      prisma.sanctumAgentNode.count({ where: { status: 'ACTIVE' } }),
      prisma.sanctumAgentNode.count({ where: { status: 'DORMANT' } }),
    ]);

    res.json({
      nodes,
      pagination: { page, limit, total },
      summary: { activeCount, dormantCount, totalMesh: activeCount + dormantCount },
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

/**
 * POST /api/sanctum/dispatch
 * Inject a task at Zoe or Director level and trace live delegation.
 */
router.post('/dispatch', async (req: Request, res: Response) => {
  try {
    const { sourceChannel, intent, payload, emergencyOverride } = req.body ?? {};
    if (!sourceChannel || !intent) {
      res.status(400).json({ error: 'sourceChannel and intent are required' });
      return;
    }

    const ticket = await sanctumExecutor.dispatchAndExecute({
      sourceChannel: String(sourceChannel),
      intent: String(intent),
      payload: typeof payload === 'object' && payload !== null ? payload : {},
      emergencyOverride: Boolean(emergencyOverride),
    });

    res.status(201).json({ ticket });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

/**
 * PATCH /api/sanctum/nodes/:id/status
 * Toggle ACTIVE / DORMANT / PAUSED per node or entire subtree.
 */
router.patch('/nodes/:id/status', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const { status, includeSubtree } = req.body ?? {};
    const validStatuses: SanctumNodeStatus[] = ['ACTIVE', 'DORMANT', 'PAUSED'];
    if (!validStatuses.includes(status)) {
      res.status(400).json({ error: 'Invalid status. Must be ACTIVE, DORMANT, or PAUSED' });
      return;
    }

    const updated = await prisma.sanctumAgentNode.update({
      where: { id },
      data: { status },
    });

    let subtreeUpdated = 0;
    if (includeSubtree) {
      const childrenRes = await prisma.sanctumAgentNode.updateMany({
        where: { parentId: id },
        data: { status },
      });
      subtreeUpdated = childrenRes.count;
    }

    res.json({ node: updated, subtreeUpdated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
