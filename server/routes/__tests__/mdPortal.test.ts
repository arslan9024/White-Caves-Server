import express from 'express';
import request from 'supertest';
import { describe, it, expect, vi } from 'vitest';
import { createMdPortalRouter } from '../mdPortal.js';

vi.mock('../../db.js', () => ({
  db: {
    department: { count: vi.fn().mockResolvedValue(12), findMany: vi.fn().mockResolvedValue([]) },
    roleAssignment: { count: vi.fn().mockResolvedValue(108), findMany: vi.fn().mockResolvedValue([]) },
    user: { count: vi.fn().mockResolvedValue(142), findMany: vi.fn().mockResolvedValue([]) },
    property: { count: vi.fn().mockResolvedValue(312), findMany: vi.fn().mockResolvedValue([]) },
    stakeholder: { count: vi.fn().mockResolvedValue(84), findMany: vi.fn().mockResolvedValue([]) },
    lead: { count: vi.fn().mockResolvedValue(640), findMany: vi.fn().mockResolvedValue([]) },
    dealPipeline: { count: vi.fn().mockResolvedValue(38), findMany: vi.fn().mockResolvedValue([]) },
    privacyOverrideAuditLog: {
      create: vi.fn().mockResolvedValue({ id: 'audit-1' }),
    },
  },
}));

function buildApp(role?: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (role) {
      (req as express.Request & { user?: { id: string; role: string } }).user = {
        id: 'user-1',
        role,
      };
    }
    next();
  });
  app.use('/api/md', createMdPortalRouter());
  return app;
}

describe('MD Portal Sovereign Routes', () => {
  it('returns 403 for non-MD roles on hub-overview, sanctum-telemetry, and privacy-override', async () => {
    const app = buildApp('employee');
    const r1 = await request(app).get('/api/md/hub-overview');
    const r2 = await request(app).get('/api/md/sanctum-telemetry');
    const r3 = await request(app)
      .post('/api/md/privacy-override')
      .send({ reason: 'Audit check', scope: 'HUB' });

    expect(r1.status).toBe(403);
    expect(r2.status).toBe(403);
    expect(r3.status).toBe(403);
  });

  it('returns masked hub-overview by default and unmasks with valid x-aeg-unmask-token', async () => {
    const app = buildApp('managing_director');
    const maskedRes = await request(app).get('/api/md/hub-overview');
    expect(maskedRes.status).toBe(200);
    expect(maskedRes.body.privacy.masked).toBe(true);

    const overrideRes = await request(app)
      .post('/api/md/privacy-override')
      .send({ reason: 'MD quarterly audit', scope: 'HUB', ttlMinutes: 15 });
    expect(overrideRes.status).toBe(201);
    expect(overrideRes.body.status).toBe('UNMASKED');
    expect(typeof overrideRes.body.data.token).toBe('string');

    const unmaskedRes = await request(app)
      .get('/api/md/hub-overview')
      .set('x-aeg-unmask-token', overrideRes.body.data.token);
    expect(unmaskedRes.status).toBe(200);
    expect(unmaskedRes.body.privacy.masked).toBe(false);
  });
});
