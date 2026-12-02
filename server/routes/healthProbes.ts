import { Router, type Request, type Response } from 'express';

export const healthProbesRouter = Router();

healthProbesRouter.get('/healthz', (_req: Request, res: Response) => {
  res.status(200).json({ status: 'ok', uptimeSec: Math.round(process.uptime()) });
});

healthProbesRouter.get('/readyz', (_req: Request, res: Response) => {
  const rssMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
  res.status(200).json({ status: 'ready', rssMb, timestamp: new Date().toISOString() });
});

export default healthProbesRouter;
