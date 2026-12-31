// server/routes/sovereignRoutesRegistry.test.ts (< 350 lines | AEG-042, AEG-051)
import express from 'express';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { requireMdFounder } from '../middleware/mdFounderGuard.js';
import { MD_FOUNDER_EMAIL } from '../middleware/mdFounderGuard.fp.js';

beforeAll(() => {
  process.env.MD_FOUNDER_EMAIL = MD_FOUNDER_EMAIL;
});

function createTestApp(user?: { id?: string; role?: string; email?: string }) {
  const app = express();
  app.use((req, _res, next) => {
    if (user) {
      (req as unknown as { user: typeof user }).user = user;
    }
    next();
  });

  const okHandler = (_req: express.Request, res: express.Response) => {
    res.status(200).json({ ok: true });
  };

  app.use('/api/hq', requireMdFounder, okHandler);
  app.use('/api/aicc-sanctum', requireMdFounder, okHandler);
  app.use('/api/admin', requireMdFounder, okHandler);

  return app;
}

describe('Sovereign MD-Only Routes (/api/hq, /api/aicc-sanctum, /api/admin)', () => {
  const endpoints = ['/api/hq/overview', '/api/aicc-sanctum/mesh', '/api/admin/users'];

  it.each(endpoints)('returns 403 for unauthenticated requests to %s', async path => {
    const app = createTestApp(undefined);
    const res = await request(app).get(path);
    expect(res.status).toBe(403);
  });

  it.each(endpoints)('returns 403 for non-MD roles (CAPTAIN, AGENT, TENANT) on %s', async path => {
    for (const role of ['CAPTAIN', 'AGENT', 'TENANT', 'HUNTER', 'EMPLOYEE']) {
      const app = createTestApp({ id: 'u-1', role, email: 'staff@whitecaves.ae' });
      const res = await request(app).get(path);
      expect(res.status).toBe(403);
    }
  });

  it.each(endpoints)('returns 200 for MANAGING_DIRECTOR with MD_FOUNDER_EMAIL on %s', async path => {
    const app = createTestApp({
      id: 'md-01',
      role: 'MANAGING_DIRECTOR',
      email: process.env.MD_FOUNDER_EMAIL || MD_FOUNDER_EMAIL,
    });
    const res = await request(app).get(path);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });
});
