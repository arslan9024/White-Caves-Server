/**
 * Viewings Routes — Unit Tests
 * Tests /api/viewings endpoints: GET / and PATCH /:id
 * All Prisma calls are mocked — no database needed.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const { mockPrisma } = vi.hoisted(() => {
  const fn = vi.fn;
  return {
    mockPrisma: {
      viewing: {
        findMany: fn().mockResolvedValue([]),
        update: fn().mockResolvedValue({
          id: 'v-1',
          scheduledAt: new Date('2099-06-15T10:00:00Z'),
          status: 'confirmed',
          property: { title: 'Marina Apt', location: 'Dubai Marina', dubaiAreaId: 'marina' },
          lead: { name: 'Client A' },
          user: { name: 'Agent A' },
        }),
      },
    },
  };
});

vi.mock('@prisma/client', () => ({
  PrismaClient: class {
    viewing = mockPrisma.viewing;
  },
}));

import viewingsRouter from './viewings.js';

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/viewings', viewingsRouter);
  return app;
}

describe('Viewings Routes — /api/viewings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET /api/viewings', () => {
    it('returns 200 with empty list', async () => {
      mockPrisma.viewing.findMany.mockResolvedValueOnce([]);
      const res = await request(createApp()).get('/api/viewings');
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.viewings).toEqual([]);
    });

    it('filters by status', async () => {
      mockPrisma.viewing.findMany.mockResolvedValueOnce([]);
      const res = await request(createApp()).get('/api/viewings?status=confirmed');
      expect(res.status).toBe(200);
      const callArgs = mockPrisma.viewing.findMany.mock.calls[0][0];
      expect(callArgs.where.status).toEqual({ equals: 'confirmed', mode: 'insensitive' });
    });

    it('filters by dubaiAreaId', async () => {
      mockPrisma.viewing.findMany.mockResolvedValueOnce([]);
      const res = await request(createApp()).get('/api/viewings?dubaiAreaId=marina');
      expect(res.status).toBe(200);
      const callArgs = mockPrisma.viewing.findMany.mock.calls[0][0];
      expect(callArgs.where.property).toEqual({ dubaiAreaId: 'marina' });
    });
  });

  describe('PATCH /api/viewings/:id', () => {
    it('updates a viewing status', async () => {
      const res = await request(createApp())
        .patch('/api/viewings/v-1')
        .send({ status: 'confirmed' });
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.viewing.id).toBe('v-1');
      expect(res.body.viewing.status).toBe('confirmed');
    });
  });
});
