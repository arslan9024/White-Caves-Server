import express from 'express';
import request from 'supertest';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockAreaFindMany, mockEmirateFindMany, mockCountryFindMany } = vi.hoisted(() => ({
  mockAreaFindMany: vi.fn(),
  mockEmirateFindMany: vi.fn(),
  mockCountryFindMany: vi.fn(),
}));

vi.mock('@prisma/client', () => ({
  PrismaClient: class {
    dubaiArea = {
      findMany: mockAreaFindMany,
    };
    emirate = {
      findMany: mockEmirateFindMany,
    };
    country = {
      findMany: mockCountryFindMany,
    };
  },
}));

import dubaiAreasRouter from './dubaiAreas';

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/dubai-areas', dubaiAreasRouter);
  return app;
}

describe('GET /api/dubai-areas/countries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns active countries ordered by sortOrder', async () => {
    mockCountryFindMany.mockResolvedValue([
      { id: 'c1', slug: 'united-arab-emirates', name: 'United Arab Emirates', isoCode: 'AE', dialCode: '+971', sortOrder: 1 },
    ]);

    const res = await request(createTestApp()).get('/api/dubai-areas/countries');
    expect(res.status).toBe(200);
    expect(res.headers['x-data-classification']).toBe('PUBLIC');
    expect(res.body.ok).toBe(true);
    expect(res.body.data[0].isoCode).toBe('AE');
  });
});

describe('GET /api/dubai-areas/emirates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns active UAE emirates ordered by sortOrder', async () => {
    mockEmirateFindMany.mockResolvedValue([
      { id: 'e1', slug: 'dubai', name: 'Dubai', code: 'DXB', sortOrder: 1 },
      { id: 'e2', slug: 'abu-dhabi', name: 'Abu Dhabi', code: 'AUH', sortOrder: 2 },
    ]);

    const res = await request(createTestApp()).get('/api/dubai-areas/emirates');
    expect(res.status).toBe(200);
    expect(res.headers['x-data-classification']).toBe('PUBLIC');
    expect(res.body.ok).toBe(true);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0].slug).toBe('dubai');
  });
});

describe('GET /api/dubai-areas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns active Dubai areas ordered by sortOrder', async () => {
    mockAreaFindMany.mockResolvedValue([
      {
        id: '65f1a2b3c4d5e6f7a8b9c0d1',
        slug: 'damac-hills-2',
        name: 'DAMAC Hills 2',
        developer: 'DAMAC',
        category: 'VILLA_COMMUNITY',
        emirateId: 'e1',
        isPriority: true,
        sortOrder: 1,
      },
    ]);

    const res = await request(createTestApp()).get('/api/dubai-areas');
    expect(res.status).toBe(200);
    expect(res.headers['x-data-classification']).toBe('PUBLIC');
    expect(res.body.ok).toBe(true);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].name).toBe('DAMAC Hills 2');
  });

  it('applies emirateSlug, priorityOnly, and search filters', async () => {
    mockAreaFindMany.mockResolvedValue([]);

    const res = await request(createTestApp()).get(
      '/api/dubai-areas?emirateSlug=dubai&priorityOnly=true&search=damac',
    );
    expect(res.status).toBe(200);
    expect(mockAreaFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isActive: true,
          isPriority: true,
          emirate: { slug: 'dubai' },
          name: { contains: 'damac', mode: 'insensitive' },
        },
      }),
    );
  });
});
