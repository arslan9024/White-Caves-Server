import { Router, type Request, type Response } from 'express';
import type { LindaSocialNurtureService } from '../services/concierge/lindaSocialNurture.service';

/**
 * 1.1 Floor 01 Concierge Social Nurture Routes (AEG-051: INTERNAL classification)
 */
export function createConciergeSocialRouter(
  nurtureService: LindaSocialNurtureService,
): Router {
  const router = Router();

  router.use((_req: Request, res: Response, next) => {
    res.setHeader('X-Data-Classification', 'INTERNAL');
    next();
  });

  router.get('/sessions', (_req: Request, res: Response) => {
    const result = nurtureService.listActiveSessions();
    res.status(200).json(result);
  });

  router.post('/handoff', (req: Request, res: Response) => {
    const { sessionId, agentId } = req.body as {
      sessionId?: string;
      agentId?: string;
    };
    if (!sessionId || !agentId) {
      res.status(400).json({
        ok: false,
        status: 'BAD_REQUEST',
        error: 'sessionId and agentId are required',
      });
      return;
    }
    const result = nurtureService.handoffToAgent(sessionId, agentId);
    res.status(result.ok ? 200 : 404).json(result);
  });

  return router;
}
