import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockFindMany, mockCount } = vi.hoisted(() => ({
  mockFindMany: vi.fn(),
  mockCount: vi.fn(),
}));

vi.mock('../database.js', () => ({
  prisma: {
    contract: {
      findMany: mockFindMany,
      count: mockCount,
    },
  },
}));

import contractsRouter from './contracts.js';

function createApp(withUser = true) {
  const app = express();
  app.use(express.json());
  if (withUser) {
    app.use((req, _res, next) => {
      (req as any).user = { id: 'admin-1', role: 'admin', permissions: ['*'] };
      next();
    });
  }
  app.use('/api/contracts', contractsRouter);
  app.use((err: any, _req: any, res: any, _next: any) => {
    res.status(err.statusCode || 500).json({ success: false, error: err.message });
  });
  return app;
}

describe('contracts routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFindMany.mockResolvedValue([{ id: 'c1', title: 'Tenancy Contract', status: 'DRAFT' }]);
    mockCount.mockResolvedValue(1);
  });

  it('returns 401 when unauthenticated', async () => {
    const res = await request(createApp(false)).get('/api/contracts');
    expect(res.status).toBe(401);
  });

  it('returns paginated contracts when authenticated', async () => {
    const res = await request(createApp(true)).get('/api/contracts');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(1);
  });
});
