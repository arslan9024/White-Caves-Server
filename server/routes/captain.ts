import { Router, Request, Response } from 'express';
import { PrismaCaptainRepository } from '../../src/captain/captain.repository.js';
import { CaptainPortalService } from '../../src/captain/captain.service.js';
import type { CaptainLeadStatus, CaptainOwnerResult } from '../../src/captain/captain.types.js';

const router = Router();
const captainService = new CaptainPortalService(new PrismaCaptainRepository());

router.get('/owner-lookup', async (req: Request, res: Response) => {
  try {
    const result = await captainService.lookupOwner({
      area: typeof req.query.area === 'string' ? req.query.area : undefined,
      cluster: typeof req.query.cluster === 'string' ? req.query.cluster : undefined,
      unitNumber: typeof req.query.unitNumber === 'string' ? req.query.unitNumber : undefined,
      dewaPremiseNumber:
        typeof req.query.dewaPremiseNumber === 'string' ? req.query.dewaPremiseNumber : undefined,
      municipalityNumber:
        typeof req.query.municipalityNumber === 'string' ? req.query.municipalityNumber : undefined,
      registrationNumber:
        typeof req.query.registrationNumber === 'string' ? req.query.registrationNumber : undefined,
    });
    if (!result.ok) {
      res.status(404).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, status: 'ERROR', error: String(err) });
  }
});

router.post('/leads/claim', async (req: Request, res: Response) => {
  try {
    const { owner, assignedTo } = req.body as {
      owner?: CaptainOwnerResult;
      assignedTo?: string;
    };
    if (!owner || !owner.propertyId) {
      res.status(400).json({ ok: false, status: 'VALIDATION_ERROR', error: 'Owner payload required.' });
      return;
    }
    const result = await captainService.claimLead(owner, assignedTo ?? 'Mr. Jerry');
    res.status(201).json(result);
  } catch (err) {
    res.status(500).json({ ok: false, status: 'ERROR', error: String(err) });
  }
});

router.get('/leads', async (req: Request, res: Response) => {
  try {
    const assignedTo =
      typeof req.query.assignedTo === 'string' && req.query.assignedTo.trim()
        ? req.query.assignedTo.trim()
        : 'Mr. Jerry';
    const result = await captainService.getMyLeads(assignedTo);
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, status: 'ERROR', error: String(err) });
  }
});

router.patch('/leads/:id/status', async (req: Request, res: Response) => {
  try {
    const { status } = req.body as { status?: CaptainLeadStatus };
    if (!status) {
      res.status(400).json({ ok: false, status: 'VALIDATION_ERROR', error: 'Status is required.' });
      return;
    }
    const result = await captainService.updateLeadStatus(String(req.params.id), status);
    if (!result.ok) {
      res.status(404).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, status: 'ERROR', error: String(err) });
  }
});

router.get('/inventory', async (req: Request, res: Response) => {
  try {
    const rawType = typeof req.query.type === 'string' ? req.query.type.toUpperCase() : 'RENT';
    const purpose: 'RENT' | 'SALE' = rawType === 'SALE' ? 'SALE' : 'RENT';
    const result = await captainService.getInventory(purpose);
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, status: 'ERROR', error: String(err) });
  }
});

export function createCaptainRouter(_repo?: unknown) {
  return router;
}

export default router;
