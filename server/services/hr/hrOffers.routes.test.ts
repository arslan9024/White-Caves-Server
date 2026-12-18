import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { DEFAULT_COMMISSION_SLABS } from '../../../shared/contracts/commissionSlab.fp.js';
import { JobOfferController } from '../../controllers/hr/jobOffer.controller.js';
import { createHrOffersRouter } from '../../routes/hrOffers.routes.js';
import { OfferPdfService } from './offerPdf.service.js';
import type { JobOfferService } from './jobOffer.service.js';

function buildApp(user?: { id: string; role: string }) {
  const mockService = {
    listOffers: vi.fn().mockResolvedValue([]),
    getOfferById: vi.fn().mockResolvedValue(null),
    createDraft: vi.fn().mockResolvedValue({ id: 'o1', offerCode: 'WC-OFF-2026-AAA111', status: 'DRAFT' }),
    updateDraft: vi.fn().mockResolvedValue({ id: 'o1', status: 'DRAFT' }),
    transitionOffer: vi.fn().mockResolvedValue({ offer: { id: 'o1', status: 'APPROVED' } }),
    toPayload: vi.fn(),
  } as unknown as JobOfferService;

  const app = express();
  app.use(express.json());
  if (user) {
    app.use((req, _res, next) => {
      (req as express.Request & { user?: { id: string; role: string } }).user = user;
      next();
    });
  }
  app.use('/api/hr/offers', createHrOffersRouter(new JobOfferController(mockService, new OfferPdfService())));
  return app;
}

describe('hrOffers.routes — Fail-Closed RBAC, Simulation & Preview', () => {
  it('fails closed (401) when unauthenticated and emits CONFIDENTIAL classification', async () => {
    const res = await request(buildApp()).get('/api/hr/offers');
    expect(res.status).toBe(401);
    expect(res.headers['x-data-classification']).toBe('CONFIDENTIAL');
  });

  it('rejects non-executive role on APPROVE transition (403)', async () => {
    const res = await request(buildApp({ id: 'u-hr', role: 'hr' }))
      .post('/api/hr/offers/o1/transition')
      .send({ action: 'APPROVE' });
    expect(res.status).toBe(403);
  });

  it('allows executive role on APPROVE transition (200)', async () => {
    const res = await request(buildApp({ id: 'u-md', role: 'md' }))
      .post('/api/hr/offers/o1/transition')
      .send({ action: 'APPROVE' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('simulates commission slabs via POST /simulate-commission', async () => {
    const res = await request(buildApp({ id: 'u-hr', role: 'hr' }))
      .post('/api/hr/offers/simulate-commission')
      .send({ grossGciAed: 120_000, mode: 'PROGRESSIVE', commissionSlabs: DEFAULT_COMMISSION_SLABS });
    expect(res.status).toBe(200);
    expect(res.body.data.agentPayoutAed).toBe(71_500);
  });

  it('renders branded HTML & text preview via POST /render-preview', async () => {
    const res = await request(buildApp({ id: 'u-hr', role: 'hr' }))
      .post('/api/hr/offers/render-preview')
      .send({
        applicantFullName: 'Zaid Al Farsi',
        positionTitle: 'Senior Property Consultant',
        customNotes: 'Zero REVORA Signature allowed',
      });
    expect(res.status).toBe(200);
    expect(res.body.data.html).toContain('Zaid Al Farsi');
    expect(res.body.data.html).not.toContain('REVORA');
  });
});
