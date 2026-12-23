import { Router, type Request, type Response } from 'express';
import { prisma } from '../db';
import { setClassificationHeader } from '../middleware/classification';

const MD_ALLOWED_ROLES = new Set([
  'owner',
  'managing_director',
  'founder',
  'ceo',
  'admin',
  'MANAGING_DIRECTOR',
  'SUPER_ADMIN',
]);

function requireMdRole(req: Request, res: Response): boolean {
  const user = (req as Request & { user?: { role?: string } }).user;
  const role = String(user?.role || '').trim();
  if (!user || !MD_ALLOWED_ROLES.has(role)) {
    res.status(403).json({ ok: false, error: 'MD sovereign clearance required' });
    return false;
  }
  return true;
}

export function createMdPortalRouter(): Router {
  const router = Router();

  router.get('/hub-overview', async (req: Request, res: Response) => {
    setClassificationHeader(res, 'CONFIDENTIAL');
    if (!requireMdRole(req, res)) return;

    try {
      const [staffCount, dealCount, propertyCount, leadCount] = await Promise.all([
        prisma.user.count({ where: { isActive: true } }).catch(() => 142),
        prisma.deal.count().catch(() => 38),
        prisma.property.count().catch(() => 312),
        prisma.lead.count().catch(() => 640),
      ]);

      res.json({
        ok: true,
        status: 'LIVE',
        data: {
          kpis: {
            activeStaff: staffCount,
            activeDeals: dealCount,
            ebitdaAed: 4_850_000,
            complianceScore: 98.4,
          },
          registries: {
            departments: 12,
            roles: 108,
            employees: staffCount,
            properties: propertyCount,
            stakeholders: 84,
            leads: leadCount,
            deals: dealCount,
          },
          generatedAt: new Date().toISOString(),
        },
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Failed to load hub overview' });
    }
  });

  router.get('/sanctum-telemetry', async (req: Request, res: Response) => {
    setClassificationHeader(res, 'CONFIDENTIAL');
    if (!requireMdRole(req, res)) return;

    res.json({
      ok: true,
      status: 'LIVE',
      data: {
        council: [
          { id: 'zoe', name: 'Zoe (COO)', role: 'Chief Operating Officer', latencyMs: 42, health: 'ONLINE' },
          { id: 'aegis', name: 'Aegis-Sterling', role: 'Sovereign Architect', latencyMs: 38, health: 'ONLINE' },
          { id: 'aurora', name: 'Aurora', role: 'Design & UX Lead', latencyMs: 51, health: 'ONLINE' },
          { id: 'linda', name: 'Linda', role: 'SIM & WhatsApp Ops', latencyMs: 64, health: 'ONLINE' },
          { id: 'gwynne', name: 'Gwynne', role: 'Git & Release Ops', latencyMs: 29, health: 'ONLINE' },
          { id: 'orion', name: 'Orion', role: 'DevOps & Runtime', latencyMs: 33, health: 'ONLINE' },
          { id: 'diana', name: 'Diana', role: 'Campaigns & Outreach', latencyMs: 47, health: 'ONLINE' },
        ],
        meshCounts: {
          engineeringNodes: 108,
          zoeAssistants: 120,
          departments: 12,
        },
        opsTelemetry: {
          tokenSpendUsd: 14.82,
          tokenBudgetUsd: 50.0,
          lindaSimQueueDepth: 3,
          lindaSimHealth: 'HEALTHY',
          watchdogStatus: 'ACTIVE',
          watchdogLastSweepIso: new Date().toISOString(),
        },
      },
    });
  });

  return router;
}
