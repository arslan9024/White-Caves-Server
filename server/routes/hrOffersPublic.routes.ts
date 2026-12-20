/**
 * hrOffersPublic.routes.ts — Candidate Self-Service Offer Acceptance API (AEG-042 / AEG-051)
 *
 * Mounted at /api/public/hr-offers (unauthenticated, token-gated, fail-closed allowlist DTO).
 */

import express from 'express';
import { db as prisma } from '../db.js';
import { JobOfferService } from '../services/hr/jobOffer.service.js';
import {
  buildCandidateOfferPublicDto,
  isAcceptanceTokenValid,
} from '../services/hr/offerToken.fp.js';

export function createHrOffersPublicRouter(offerService?: JobOfferService): express.Router {
  const router = express.Router();
  const service = offerService ?? new JobOfferService(prisma);

  router.get('/:token', async (req, res) => {
    res.setHeader('X-Data-Classification', 'PUBLIC');
    try {
      const token = (req.params.token || '').trim();
      if (!token) {
        res.status(400).json({ success: false, error: 'Offer token is required.' });
        return;
      }

      const record = await prisma.jobOffer.findUnique({ where: { acceptanceToken: token } });
      if (!record || !isAcceptanceTokenValid(record.acceptanceTokenExpiresAt, new Date())) {
        res.status(404).json({ success: false, error: 'Offer link is invalid or has expired.' });
        return;
      }

      const payload = service.toPayload(record);
      res.status(200).json({ success: true, data: buildCandidateOfferPublicDto(payload) });
    } catch (err) {
      res.status(500).json({
        success: false,
        error: err instanceof Error ? err.message : 'Failed to load offer.',
      });
    }
  });

  router.post('/:token/respond', async (req, res) => {
    res.setHeader('X-Data-Classification', 'PUBLIC');
    try {
      const token = (req.params.token || '').trim();
      const decision = req.body?.decision;
      if (decision !== 'ACCEPT' && decision !== 'DECLINE') {
        res.status(400).json({ success: false, error: 'decision must be ACCEPT or DECLINE.' });
        return;
      }

      const record = await prisma.jobOffer.findUnique({ where: { acceptanceToken: token } });
      if (!record || !isAcceptanceTokenValid(record.acceptanceTokenExpiresAt, new Date())) {
        res.status(404).json({ success: false, error: 'Offer link is invalid or has expired.' });
        return;
      }

      if (record.status !== 'SENT') {
        res.status(409).json({
          success: false,
          error: `This offer has already been ${record.status.toLowerCase()}.`,
        });
        return;
      }

      const result = await service.transitionOffer(record.id, decision, 'CANDIDATE_SELF_SERVICE');
      res.status(200).json({
        success: true,
        data: {
          offerCode: result.offer.offerCode,
          status: result.offer.status,
          message:
            decision === 'ACCEPT'
              ? 'Thank you! Your offer acceptance has been recorded and HR onboarding has started.'
              : 'Your response has been recorded. Thank you for your time.',
        },
      });
    } catch (err) {
      res.status(409).json({
        success: false,
        error: err instanceof Error ? err.message : 'Failed to record response.',
      });
    }
  });

  return router;
}

export default createHrOffersPublicRouter();
