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

  it('GET /api/captain/dashboard returns captain profile, progress, kpis, and tasks', async () => {
    mockService.getMyLeads.mockResolvedValue({
      ok: true,
      status: 'OK',
      data: [
        {
          id: 'lead-1',
          cluster: 'Akoya',
          unitNumber: '1204',
          ownerName: 'Ahmed',
          status: 'AVAILABLE_FOR_RENT',
          area: 'DAMAC Hills 2',
          updatedAt: '2026-12-23T00:00:00.000Z',
        },
      ],
    });

    const res = await request(app).get('/api/captain/dashboard');
    expect(res.status).toBe(200);
    expect(res.body.captain.name).toBe('Mr. Jerry');
    expect(res.body.kpis.monthlyWarmLeads).toBe(1);
    expect(res.body.tasks).toHaveLength(1);
    expect(res.body.tasks[0].dealType).toBe('RENT');
  });

  it('POST /api/captain/verify-unlock returns verified payload on match and 400 on failure', async () => {
    mockService.lookupOwner.mockResolvedValueOnce({
      ok: true,
      status: 'FOUND',
      data: {
        propertyId: 'prop-1',
        unitNumber: '1204',
        cluster: 'Vardon',
        ownerMobile: '+971500000001',
      },
    });

    const okRes = await request(app)
      .post('/api/captain/verify-unlock')
      .send({ dewaPremiseNo: '123456', unitNumber: '1204', clusterName: 'Vardon' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.verified).toBe(true);
    expect(okRes.body.payload.xpAwarded).toBe(500);

    mockService.lookupOwner.mockResolvedValueOnce({
      ok: false,
      status: 'NOT_FOUND',
      error: 'Verification failed',
    });

    const badRes = await request(app)
      .post('/api/captain/verify-unlock')
      .send({ unitNumber: '9999' });
    expect(badRes.status).toBe(400);
    expect(badRes.body.verified).toBe(false);
  });

  it('PATCH /api/captain/leads/:id/availability routes LEASING to Daisy, SECONDARY to Deborah L. Jones, and OFF_PLAN to Emma Weston', async () => {
    const missingRes = await request(app).patch('/api/captain/leads/lead-1/availability').send({});
    expect(missingRes.status).toBe(400);

    mockService.updateLeadStatus.mockResolvedValueOnce({
      ok: true,
      status: 'UPDATED',
      data: { lead: { id: 'lead-1', status: 'AVAILABLE_FOR_RENT' } },
    });
    const rentRes = await request(app)
      .patch('/api/captain/leads/lead-1/availability')
      .send({ availability: 'AVAILABLE_FOR_RENT' });
    expect(rentRes.status).toBe(200);
    expect(rentRes.body.lead.marketSegment).toBe('LEASING');
    expect(rentRes.body.routing).toEqual({ supervisorName: 'Daisy', supervisorCode: 'SUP-04-1-01-1' });

    mockService.updateLeadStatus.mockResolvedValueOnce({
      ok: true,
      status: 'UPDATED',
      data: { lead: { id: 'lead-2', status: 'AVAILABLE_FOR_SALE' } },
    });
    const secondaryRes = await request(app)
      .patch('/api/captain/leads/lead-2/availability')
      .send({ availability: 'AVAILABLE_FOR_SALE', marketSegment: 'SECONDARY' });
    expect(secondaryRes.status).toBe(200);
    expect(secondaryRes.body.lead.marketSegment).toBe('SECONDARY');
    expect(secondaryRes.body.routing).toEqual({ supervisorName: 'Deborah L. Jones', supervisorCode: 'SUP-01-1-01-2' });

    mockService.updateLeadStatus.mockResolvedValueOnce({
      ok: true,
      status: 'UPDATED',
      data: { lead: { id: 'lead-3', status: 'AVAILABLE_FOR_SALE' } },
    });
    const offPlanRes = await request(app)
      .patch('/api/captain/leads/lead-3/availability')
      .send({ availability: 'AVAILABLE_FOR_SALE', marketSegment: 'OFF_PLAN' });
    expect(offPlanRes.status).toBe(200);
    expect(offPlanRes.body.lead.marketSegment).toBe('OFF_PLAN');
    expect(offPlanRes.body.routing).toEqual({ supervisorName: 'Emma Weston', supervisorCode: 'SUP-01-1-01-3' });
  });

  it('PATCH /api/captain/profile updates profile fields and returns updated dashboard', async () => {
    mockService.getMyLeads.mockResolvedValue({ ok: true, status: 'OK', data: [] });

    const res = await request(app)
      .patch('/api/captain/profile')
      .send({ bio: 'Updated Bio', activeClusters: ['Vardon', 'Claret'] });
    expect(res.status).toBe(200);
    expect(res.body.captain.bio).toBe('Updated Bio');
    expect(res.body.captain.activeClusters).toEqual(['Vardon', 'Claret']);
  });
});
