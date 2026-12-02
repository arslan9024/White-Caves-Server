/**
 * White Caves Real Estate LLC - V1 REST API Integration Tests
 * Standard: AEGIS Canonical 7-Category Architecture Standard (Tests)
 * Single Purpose File Law: < 350 lines
 */

import { describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

vi.mock('../middleware/rbac.js', () => ({
  requirePermission: () => (_req: any, _res: any, next: any) => next(),
}));

vi.mock('../middleware/auth.js', () => ({
  authenticate: (req: any, _res: any, next: any) => {
    req.user = { id: 'test-user', userId: 'test-user', role: 'admin' };
    next();
  },
  requireAuth: (req: any, _res: any, next: any) => {
    req.user = { id: 'test-user', userId: 'test-user', role: 'admin' };
    next();
  },
}));
import v1DealsRouter from './v1Deals.js';
import v1CustomersRouter from './v1Customers.js';
import v1RelationshipsRouter from './v1Relationships.js';
import v1DocumentsRouter from './v1Documents.js';
import v1TasksRouter from './v1Tasks.js';

function createTestApp(): express.Application {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    req.user = { id: 'test-user', userId: 'test-user', role: 'admin' };
    next();
  });
  app.use('/api/v1/deals', v1DealsRouter);
  app.use('/api/v1/customers', v1CustomersRouter);
  app.use('/api/v1/relationships', v1RelationshipsRouter);
  app.use('/api/v1/documents', v1DocumentsRouter);
  app.use('/api/v1/tasks', v1TasksRouter);
  return app;
}

describe('V1 REST API Routes Suite', () => {
  const app = createTestApp();

  describe('/api/v1/deals endpoints', () => {
    it('GET /api/v1/deals returns canonical deals list', async () => {
      const res = await request(app).get('/api/v1/deals').expect(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    it('GET /api/v1/deals/:id returns single deal', async () => {
      const res = await request(app).get('/api/v1/deals/DEAL-001').expect(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe('DEAL-001');
    });

    it('POST /api/v1/deals creates a new deal', async () => {
      const payload = {
        title: 'New Luxury Penthouse Deal',
        dealType: 'SALES',
        valueAED: 12000000,
        commissionAED: 240000,
      };
      const res = await request(app).post('/api/v1/deals').send(payload).expect(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toBe('New Luxury Penthouse Deal');
    });
  });

  describe('/api/v1/customers endpoints', () => {
    it('GET /api/v1/customers returns customers list', async () => {
      const res = await request(app).get('/api/v1/customers').expect(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    it('POST /api/v1/customers creates a new customer', async () => {
      const payload = {
        fullName: 'Sheikh Mansoor',
        email: 'mansoor@uae.gov.ae',
        customerType: 'INVESTOR',
      };
      const res = await request(app).post('/api/v1/customers').send(payload).expect(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.fullName).toBe('Sheikh Mansoor');
    });

    it('POST /api/v1/customers/:id/step advances transaction step', async () => {
      const res = await request(app)
        .post('/api/v1/customers/CUST-001/step')
        .send({ nextStep: 16, stepName: 'KEY_HANDOVER' })
        .expect(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.currentStep).toBe(16);
    });
  });

  describe('/api/v1/relationships endpoints', () => {
    it('GET /api/v1/relationships returns relational chains', async () => {
      const res = await request(app).get('/api/v1/relationships').expect(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    it('GET /api/v1/relationships/:id returns single chain', async () => {
      const res = await request(app).get('/api/v1/relationships/REL-001').expect(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe('REL-001');
    });
  });

  describe('/api/v1/documents endpoints', () => {
    it('GET /api/v1/documents returns document vault files', async () => {
      const res = await request(app).get('/api/v1/documents').expect(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    it('POST /api/v1/documents/verify sets status to VERIFIED', async () => {
      const res = await request(app)
        .post('/api/v1/documents/verify')
        .send({ id: 'DOC-001', verifiedBy: 'Henry Legal OCR' })
        .expect(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('VERIFIED');
    });
  });

  describe('/api/v1/tasks endpoints & entity synchronization', () => {
    it('GET /api/v1/tasks returns canonical catalog of tasks', async () => {
      const res = await request(app).get('/api/v1/tasks').expect(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    it('GET /api/v1/tasks/:id returns single task with RUP dossier', async () => {
      const res = await request(app).get('/api/v1/tasks/TSK-001').expect(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.taskCode).toBe('TSK-001');
      expect(res.body.data.useCase).toBeDefined();
    });

    it('POST /api/v1/tasks creates a new operational task instance', async () => {
      const payload = {
        title: 'Attest Power of Attorney with Dubai Courts',
        pillarId: 'pillar-1',
        category: 'REGULATORY',
        priority: 'CRITICAL',
      };
      const res = await request(app).post('/api/v1/tasks').send(payload).expect(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toBe(payload.title);
    });

    it('POST /api/v1/tasks/:id/complete commits status and synchronizes entity records', async () => {
      const res = await request(app)
        .post('/api/v1/tasks/TSK-001/complete')
        .send({
          awardedXp: 150,
          outputs: { vacancyStatus: 'OCCUPIED' },
          entityId: 'PROP-001',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('COMPLETED');
      expect(res.body.awardedXp).toBe(150);
      expect(res.body.syncedEntities).toBeDefined();
    });
  });
});
