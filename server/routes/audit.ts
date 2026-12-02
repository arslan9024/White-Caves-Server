import { Router, Request, Response } from 'express';
import { immutableAuditLogService } from '../services/audit/immutableAuditLog.service.js';

const router = Router();

/**
 * POST /api/audit/unmask
 * Records an audited 30-second MD privacy unmask event with masked before/after diffs.
 */
router.post('/unmask', (req: Request, res: Response) => {
  const actorId = String(req.user?.id || req.body?.actorId || 'MD-01');
  const targetId = String(req.body?.targetId || 'unknown-target');
  const field = String(req.body?.field || 'phone');

  const entry = immutableAuditLogService.record({
    action: 'MD_PRIVACY_UNMASK',
    actorId,
    targetId,
    before: { [field]: req.body?.maskedValue ?? '****', visibility: 'MASKED' },
    after: { [field]: req.body?.maskedValue ?? '****', visibility: 'UNMASKED_30S' },
  });

  res.status(201).json({
    success: true,
    data: {
      auditId: entry.id,
      expiresInSeconds: 30,
      timestamp: entry.timestamp,
    },
  });
});

/**
 * GET /api/audit/logs
 * Returns recent immutable audit log entries.
 */
router.get('/logs', (req: Request, res: Response) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));
  res.status(200).json({
    success: true,
    data: immutableAuditLogService.listRecent(limit),
  });
});

export default router;
