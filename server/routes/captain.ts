import { Router, Request, Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import { CaptainService } from '../services/captain/captain.service.js';
import type { CaptainLeadAvailability } from '../services/captain/captainFiveKey.fp.js';

const CAPTAIN_ALLOWED_ROLES = new Set([
  'CAPTAIN',
  'ACTING_CAPTAIN',
  'SQUAD_CAPTAIN',
  'ADMIN',
  'MD',
  'ROLE_MD_FLOOR13',
]);

type AuthRequest = Request & { user?: { id?: string; role?: string } };

function requireCaptainRole(req: AuthRequest, res: Response): string | null {
  const userId = req.user?.id;
  const role = req.user?.role ?? '';
  if (!userId) {
    res.status(401).json({ error: 'UNAUTHORIZED' });
    return null;
  }
  if (!CAPTAIN_ALLOWED_ROLES.has(role)) {
    res.status(403).json({ error: 'FORBIDDEN_CAPTAIN_ROLE' });
    return null;
  }
  return userId;
}

export function createCaptainRouter(prisma: PrismaClient): Router {
  const router = Router();
  const service = new CaptainService(prisma);

  router.post('/verify-unlock', async (req: AuthRequest, res: Response) => {
    const userId = requireCaptainRole(req, res);
    if (!userId) return;

    const result = await service.verifyAndUnlock(userId, req.ip ?? 'unknown', {
      dewaPremiseNo: String(req.body?.dewaPremiseNo ?? ''),
      unitNumber: String(req.body?.unitNumber ?? ''),
      clusterName: String(req.body?.clusterName ?? ''),
      clusterNumber: String(req.body?.clusterNumber ?? ''),
      municipalityOrRegNo: String(req.body?.municipalityOrRegNo ?? ''),
    });

    return res.status(result.status).json(result.body);
  });

  router.patch('/leads/:id/availability', async (req: AuthRequest, res: Response) => {
    const userId = requireCaptainRole(req, res);
    if (!userId) return;

    const availability = String(req.body?.availability ?? '') as CaptainLeadAvailability;
    const valid = new Set([
      'AVAILABLE_FOR_RENT',
      'AVAILABLE_FOR_SALE',
      'BOTH',
      'NOT_AVAILABLE',
      'VACANT',
      'AVAILABLE_IN_FUTURE',
    ]);
    if (!valid.has(availability)) {
      return res.status(400).json({ error: 'INVALID_AVAILABILITY' });
    }

    const result = await service.updateLeadAvailability(userId, String(req.params.id), availability, {
      askingRentAed: typeof req.body?.askingRentAed === 'number' ? req.body.askingRentAed : undefined,
      chequeTerms: typeof req.body?.chequeTerms === 'string' ? req.body.chequeTerms : undefined,
      askingSalePriceAed: typeof req.body?.askingSalePriceAed === 'number' ? req.body.askingSalePriceAed : undefined,
      notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
    });
    return res.status(200).json(result);
  });

  router.get('/dashboard', async (req: AuthRequest, res: Response) => {
    const userId = requireCaptainRole(req, res);
    if (!userId) return;

    const data = await service.getDashboard(userId);
    return res.status(200).json(data);
  });

  router.patch('/profile', async (req: AuthRequest, res: Response) => {
    const userId = requireCaptainRole(req, res);
    if (!userId) return;

    const data = await service.updateProfile(userId, {
      name: typeof req.body?.name === 'string' ? req.body.name : undefined,
      whatsappContact: typeof req.body?.whatsappContact === 'string' ? req.body.whatsappContact : undefined,
      bio: typeof req.body?.bio === 'string' ? req.body.bio : undefined,
      activeClusters: Array.isArray(req.body?.activeClusters)
        ? req.body.activeClusters.map(String)
        : undefined,
    });

    return res.status(200).json(data);
  });

  return router;
}
