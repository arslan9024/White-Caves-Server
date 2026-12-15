import { Router, Request, Response } from 'express';
import { HunterRewardService } from '../services/compliance/hunterReward.service.js';
import { calculateDealAndTargetXP } from '../services/compliance/hunterXpMath.fp.js';
import { calculateSquadLeaderMetrics, SQUAD_LEADER_CONFIG } from '../services/compliance/hunterSquadMath.fp.js';

export function createHunterRouter(rewardService: HunterRewardService): Router {
  const router = Router();

  router.post('/verify-unlock', async (req: Request, res: Response) => {
    const user = (req as Request & { user?: { id?: string; role?: string } }).user;
    const hunterId = user?.id ?? String(req.body?.hunterId ?? '');
    const role = user?.role ?? 'ROLE_GUEST';

    if (!hunterId) {
      return res.status(401).json({ verified: false, error: 'UNAUTHORIZED' });
    }

    const result = await rewardService.verifyAndUnlock(hunterId, role, {
      dewaPremiseNo: String(req.body?.dewaPremiseNo ?? ''),
      unitNumber: String(req.body?.unitNumber ?? ''),
      clusterName: String(req.body?.clusterName ?? ''),
      clusterNumber: String(req.body?.clusterNumber ?? ''),
    });

    return res.status(result.status).json(result.body);
  });

  router.post('/squad/invite', (req: Request, res: Response) => {
    const user = (req as Request & { user?: { id?: string; role?: string } }).user;
    const role = user?.role ?? 'ROLE_GUEST';
    if (role !== 'ROLE_HUNTER_TEAM_LEADER' && role !== 'ROLE_MD_FLOOR13' && role !== 'ADMIN') {
      return res.status(403).json({ error: 'FORBIDDEN_ROLE' });
    }

    const currentSquadSize = Number(req.body?.currentSquadSize ?? 0);
    if (currentSquadSize >= SQUAD_LEADER_CONFIG.maxActiveMembers) {
      return res.status(400).json({ error: 'SQUAD_MAX_CAP_REACHED', maxCap: SQUAD_LEADER_CONFIG.maxActiveMembers });
    }

    return res.status(201).json({
      invited: true,
      recruitEmail: String(req.body?.recruitEmail ?? ''),
      nextSquadSize: currentSquadSize + 1,
    });
  });

  router.get('/leaderboard', (_req: Request, res: Response) => {
    const sampleHunter = calculateDealAndTargetXP({
      grossCommissionAED: 10000,
      verifiedCount: 5,
      mistakeCount: 0,
      consecutiveTargetMonths: 1,
    });
    const sampleSquad = calculateSquadLeaderMetrics({
      personalGrossAED: 10000,
      teamMembersGrossAED: 20000,
      activeTrainedMembersCount: 3,
      personalVerifiedCount: 10,
      memberVerifiedCount: 20,
      memberClosedDealsCount: 2,
      mistakeCount: 0,
    });

    return res.status(200).json({ sampleHunter, sampleSquad });
  });

  return router;
}
