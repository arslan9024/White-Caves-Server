import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const { mockService } = vi.hoisted(() => ({
  mockService: {
    lookupOwner: vi.fn(),
    claimLead: vi.fn(),
    getMyLeads: vi.fn(),
    updateLeadStatus: vi.fn(),
    getInventory: vi.fn(),
  },
}));

vi.mock('../../src/captain/captain.service.js', () => ({
  CaptainPortalService: function () {
    return mockService;
  },
}));

vi.mock('../../src/captain/captain.repository.js', () => ({
  PrismaCaptainRepository: function () {
    return {};
  },
}));

import captainRouter from './captain.js';

describe('/api/captain routes', () => {
  const app = express();
  app.use(express.json());
  app.use('/api/captain', captainRouter);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET /api/captain/owner-lookup returns 200 when owner found', async () => {
    mockService.lookupOwner.mockResolvedValue({
      ok: true,
      status: 'FOUND',
      data: { propertyId: 'prop-1', ownerName: 'Ahmed' },
    });

    const res = await request(app).get('/api/captain/owner-lookup?area=Marina&unitNumber=1204');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(mockService.lookupOwner).toHaveBeenCalledWith(
      expect.objectContaining({ area: 'Marina', unitNumber: '1204' })
    );
  });

  it('GET /api/captain/owner-lookup returns 404 when not found', async () => {
    mockService.lookupOwner.mockResolvedValue({ ok: false, status: 'NOT_FOUND' });

    const res = await request(app).get('/api/captain/owner-lookup?area=Unknown');
    expect(res.status).toBe(404);
    expect(res.body.ok).toBe(false);
  });

  it('POST /api/captain/leads/claim returns 400 when owner payload missing', async () => {
    const res = await request(app).post('/api/captain/leads/claim').send({});
    expect(res.status).toBe(400);
    expect(res.body.status).toBe('VALIDATION_ERROR');
  });

  it('POST /api/captain/leads/claim returns 201 when claimed', async () => {
    mockService.claimLead.mockResolvedValue({
      ok: true,
      status: 'CLAIMED',
      data: { id: 'lead-1', assignedTo: 'Mr. Jerry' },
    });

    const res = await request(app)
      .post('/api/captain/leads/claim')
      .send({ owner: { propertyId: 'prop-1', ownerName: 'Ahmed' } });

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    expect(mockService.claimLead).toHaveBeenCalledWith(
      expect.objectContaining({ propertyId: 'prop-1' }),
      'Mr. Jerry'
    );
  });

  it('GET /api/captain/leads returns leads for assignedTo', async () => {
    mockService.getMyLeads.mockResolvedValue({ ok: true, status: 'OK', data: [] });

    const res = await request(app).get('/api/captain/leads');
    expect(res.status).toBe(200);
    expect(mockService.getMyLeads).toHaveBeenCalledWith('Mr. Jerry');
  });

  it('PATCH /api/captain/leads/:id/status updates status or returns 400/404', async () => {
    const badRes = await request(app).patch('/api/captain/leads/lead-1/status').send({});
    expect(badRes.status).toBe(400);

    mockService.updateLeadStatus.mockResolvedValue({ ok: true, status: 'UPDATED' });
    const okRes = await request(app)
      .patch('/api/captain/leads/lead-1/status')
      .send({ status: 'INTERESTED_IN_RENT' });
    expect(okRes.status).toBe(200);
    expect(mockService.updateLeadStatus).toHaveBeenCalledWith('lead-1', 'INTERESTED_IN_RENT');
  });

  it('GET /api/captain/inventory?type=RENT|SALE passes purpose to service', async () => {
    mockService.getInventory.mockResolvedValue({ ok: true, status: 'OK', data: [] });

    const rentRes = await request(app).get('/api/captain/inventory?type=RENT');
    expect(rentRes.status).toBe(200);
    expect(mockService.getInventory).toHaveBeenCalledWith('RENT');

    const saleRes = await request(app).get('/api/captain/inventory?type=SALE');
    expect(saleRes.status).toBe(200);
    expect(mockService.getInventory).toHaveBeenCalledWith('SALE');
  });
});
