/**
 * hrOffers.routes.ts — Floor 3 HR Job Offer Engine REST Routes (AEG-042 / AEG-051)
 * Mounted at /api/hr/offers
 */

import express from 'express';
import { db as prisma } from '../db.js';
import { JobOfferController } from '../controllers/hr/jobOffer.controller.js';
import { JobOfferService } from '../services/hr/jobOffer.service.js';
import { requireHrOfferAccess } from './hrOffers.access.js';

export function createHrOffersRouter(controller?: JobOfferController): express.Router {
  const router = express.Router();
  const ctrl = controller ?? new JobOfferController(new JobOfferService(prisma));

  router.get('/', requireHrOfferAccess('read'), ctrl.list);
  router.post('/simulate-commission', requireHrOfferAccess('read'), ctrl.simulateCommission);
  router.post('/render-preview', requireHrOfferAccess('read'), ctrl.renderPreview);
  router.get('/:id', requireHrOfferAccess('read'), ctrl.getById);
  router.post('/', requireHrOfferAccess('write'), ctrl.create);
  router.patch('/:id', requireHrOfferAccess('write'), ctrl.update);
  router.post('/:id/transition', (req, res, next) => {
    const level = req.body?.action === 'APPROVE' ? 'approve' : 'write';
    return requireHrOfferAccess(level)(req, res, next);
  }, ctrl.transition);
  router.get('/:id/pdf', requireHrOfferAccess('read'), ctrl.downloadPdf);

  return router;
}

export default createHrOffersRouter();
