/**
 * hrOffers.routes.ts — Floor 3 HR Job Offer Engine REST Routes (AEG-042 / AEG-051)
 * Mounted at /api/hr/offers
 */

import express from 'express';
import { db as prisma } from '../db.js';
import { JobOfferController } from '../controllers/hr/jobOffer.controller.js';
import { JobOfferService } from '../services/hr/jobOffer.service.js';
import { requireHrOfferAccess } from './hrOffers.access.js';
import { getJobRolesByTrack, validateRoleTrackEligibility } from '../services/hr/jobRoleCatalog.fp.js';
import { evaluateExperiencedProbationGate, evaluateFresherTrainingGate } from '../services/hr/candidateTrackGate.fp.js';

export function createHrOffersRouter(controller?: JobOfferController): express.Router {
  const router = express.Router();
  router.use((req, res, next) => {
    const role = String((req as { user?: { role?: string } }).user?.role ?? '').toUpperCase().trim();
    if (role === 'CAPTAIN' || role === 'ACTING_CAPTAIN' || role === 'SQUAD_CAPTAIN') {
      res.status(403).json({ ok: false, error: 'CAPTAIN role cannot access HR endpoints' });
      return;
    }
    next();
  });
  const ctrl = controller ?? new JobOfferController(new JobOfferService(prisma));

  router.get('/', requireHrOfferAccess('read'), ctrl.list);
  router.get('/roles', requireHrOfferAccess('read'), (req, res) => {
    const track = req.query.track === 'FRESHER' ? 'FRESHER' : 'EXPERIENCED';
    const roleCode = typeof req.query.roleCode === 'string' ? req.query.roleCode : undefined;
    if (roleCode) {
      return res.json(validateRoleTrackEligibility(roleCode, track));
    }
    return res.json({ ok: true, status: 'ROLES_LISTED', data: getJobRolesByTrack(track) });
  });
  router.post('/evaluate-track', requireHrOfferAccess('read'), (req, res) => {
    const track = req.body?.track === 'FRESHER' ? 'FRESHER' : 'EXPERIENCED';
    if (track === 'FRESHER') {
      return res.json(evaluateFresherTrainingGate({
        completedModules: Number(req.body?.completedModules ?? 0),
        totalRequiredModules: Number(req.body?.totalRequiredModules ?? 1),
      }));
    }
    return res.json(evaluateExperiencedProbationGate({
      dealsClosedInProbation: Number(req.body?.dealsClosedInProbation ?? 0),
      requiredDeals: Number(req.body?.requiredDeals ?? 1),
      probationEndsAtIso: String(req.body?.probationEndsAtIso ?? new Date().toISOString()),
      nowIso: new Date().toISOString(),
    }));
  });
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
